
-- Nova taxa fixa Shopee: R$4,00 até 30/09/2026 e R$4,50 a partir de 01/10/2026.
-- Afeta apenas as ESTIMATIVAS (pedidos sem repasse confirmado); taxas reais
-- continuam vindo da API.

CREATE OR REPLACE FUNCTION public.analise_margem_sku_impl(p_de date, p_ate date, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(item_id bigint, model_id bigint, sku text, produto text, unidades bigint, preco_medio numeric, custo_periodo numeric, custo_atual numeric, liquido_unitario numeric, lucro_unitario numeric, margem_pct numeric, preco_minimo numeric, roas_minimo numeric, situacao text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with itens as (
    select pic.item_id, pic.model_id, pic.quantidade, pic.receita, pic.custo_total, pic.custo_vigente,
           pic.receita / nullif(sum(pic.receita) over (partition by pic.order_sn), 0) as fatia,
           p.comissao, p.taxa_servico, p.taxa_transacao,
           case when (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date >= date '2026-10-01'
                then 4.50 else 4.00 end as taxa_fixa
    from public.pedido_itens_custeado pic
    join public.pedidos p on p.order_sn = pic.order_sn
    where (pic.data_criacao_pedido at time zone 'America/Sao_Paulo')::date
          between p_de and p_ate
      and pic.status_pedido not in ('UNPAID', 'CANCELLED', 'TO_RETURN')
      and (((p_loja_id is null and (pic.loja_id <> 999 or (select public.eh_demo()))) or pic.loja_id = p_loja_id) and (pic.loja_id = 999 or not (select public.eh_demo())))
  ),
  vendas as (
    select
      item_id,
      model_id,
      sum(quantidade)::bigint as unidades,
      case when sum(quantidade) = 0 then null
           else sum(receita) / sum(quantidade) end as preco_vendido,
      case when sum(quantidade) filter (where custo_vigente is not null) = 0
           then null
           else sum(custo_total) filter (where custo_vigente is not null)
                / sum(quantidade) filter (where custo_vigente is not null)
      end as custo_medio,
      -- Líquido real: receita menos a fatia proporcional da comissão +
      -- taxa de serviço + taxa de transação do pedido (dado real da
      -- Shopee via escrow), só com pedidos já com repasse confirmado.
      case when sum(quantidade) filter (where comissao is not null) = 0
           then null
           else sum(receita - (coalesce(comissao,0)+coalesce(taxa_servico,0)+coalesce(taxa_transacao,0)) * coalesce(fatia,1))
                filter (where comissao is not null)
                / sum(quantidade) filter (where comissao is not null)
      end as liquido_medio,
      -- Estimativa por unidade com taxa fixa conforme a data do pedido
      case when sum(quantidade) = 0 then null
           else sum(receita * 0.80 - taxa_fixa * quantidade) / sum(quantidade)
      end as liquido_estimado
    from itens
    group by item_id, model_id
  ),
  calc as (
    select
      p.item_id,
      p.model_id,
      p.sku,
      coalesce(p.produto, '') || case
        when nullif(p.variacao, '') is null then ''
        else ' - ' || p.variacao
      end as produto,
      coalesce(v.unidades, 0)::bigint as unidades,
      coalesce(v.preco_vendido, p.preco_atual) as preco_medio,
      v.custo_medio,
      v.liquido_medio,
      v.liquido_estimado,
      coalesce(atual.custo_unitario, atual_fallback.custo_unitario) as custo_atual
    from public.produtos p
    left join vendas v
      on v.item_id = p.item_id and v.model_id = p.model_id
    left join lateral (
      select pc.custo_unitario
      from public.produto_custos pc
      where pc.item_id = p.item_id
        and pc.model_id = p.model_id
        and pc.vigencia_fim is null
      order by pc.vigencia_inicio desc
      limit 1
    ) atual on true
    left join lateral (
      select pc2.custo_unitario
      from public.produtos pp
      join public.produto_custos pc2
        on pc2.item_id = pp.item_id and pc2.model_id = pp.model_id
      where atual.custo_unitario is null
        and nullif(p.sku, '') is not null
        and pp.sku = p.sku
        and pp.loja_id = (select min(id) from public.lojas where status = 'ativa')
        and pc2.vigencia_fim is null
      order by pc2.vigencia_inicio desc
      limit 1
    ) atual_fallback on true
    where (((p_loja_id is null and (p.loja_id <> 999 or (select public.eh_demo()))) or p.loja_id = p_loja_id) and (p.loja_id = 999 or not (select public.eh_demo())))
  ),
  fim as (
    select c.*,
           coalesce(c.custo_medio, c.custo_atual) as custo_periodo,
           coalesce(c.liquido_medio, c.liquido_estimado, c.preco_medio * 0.80 - 4.50) as liquido_un
    from calc c
  )
  select
    f.item_id, f.model_id, f.sku, f.produto, f.unidades,
    round(f.preco_medio, 2),
    round(f.custo_periodo, 4),
    round(f.custo_atual, 4),
    round(f.liquido_un, 2),
    case when f.custo_periodo is null then null
         else round(f.liquido_un - f.custo_periodo, 2) end,
    case when f.custo_periodo is null or coalesce(f.preco_medio, 0) = 0 then null
         else round(100.0 * (f.liquido_un - f.custo_periodo) / f.preco_medio, 1) end,
    -- preço mínimo é para vendas futuras: usa a taxa nova de R$4,50
    case when f.custo_atual is null then null
         else round((f.custo_atual + 4.50) / 0.80, 2) end,
    case when f.custo_atual is null
           or (f.liquido_un - f.custo_atual) <= 0 then null
         else round(f.preco_medio / (f.liquido_un - f.custo_atual), 2) end,
    case
      when f.custo_periodo is null then 'sem custo'
      when f.liquido_un - f.custo_periodo < 0 then 'prejuizo'
      when 100.0 * (f.liquido_un - f.custo_periodo)
           / nullif(f.preco_medio, 0) < 10 then 'margem baixa'
      else 'ok'
    end
  from fim f
  order by f.unidades desc, f.produto;
$function$;

CREATE OR REPLACE FUNCTION public.produtos_giro_ordenado(p_dias integer DEFAULT 30, p_sort text DEFAULT 'grupo'::text, p_dir text DEFAULT 'asc'::text)
 RETURNS TABLE(item_id bigint, model_id bigint, sku text, produto text, variacao text, preco_atual numeric, estoque_disponivel integer, vendidos_periodo bigint, media_diaria numeric, dias_de_estoque numeric, status_item text, imagem_url text, custo_unitario numeric, margem_pct numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_dir text := CASE WHEN lower(coalesce(p_dir,'asc')) = 'desc' THEN 'DESC' ELSE 'ASC' END;
  v_sort text := lower(coalesce(p_sort,'grupo'));
  v_order text;
BEGIN
  v_order := CASE v_sort
    WHEN 'produto'    THEN format('produto %s NULLS LAST, variacao ASC NULLS LAST', v_dir)
    WHEN 'variacao'   THEN format('variacao %s NULLS LAST, produto ASC NULLS LAST', v_dir)
    WHEN 'sku'        THEN format('sku %s NULLS LAST', v_dir)
    WHEN 'preco'      THEN format('preco_atual %s NULLS LAST', v_dir)
    WHEN 'estoque'    THEN format('estoque_disponivel %s NULLS LAST', v_dir)
    WHEN 'vendidos'   THEN format('vendidos_periodo %s NULLS LAST', v_dir)
    WHEN 'media'      THEN format('media_diaria %s NULLS LAST', v_dir)
    WHEN 'dias'       THEN format('dias_de_estoque %s NULLS LAST', v_dir)
    WHEN 'custo'      THEN format('custo_unitario %s NULLS LAST', v_dir)
    WHEN 'margem'     THEN format('margem_pct %s NULLS LAST', v_dir)
    ELSE 'produto ASC NULLS LAST, variacao ASC NULLS LAST'
  END;

  RETURN QUERY EXECUTE format($f$
    WITH vendas AS (
      SELECT pi.item_id, pi.model_id,
             SUM(pi.quantidade)::bigint AS vendidos,
             SUM(pi.receita) AS receita_total,
             SUM(pi.receita * 0.80
                 - (CASE WHEN (pi.data_criacao_pedido at time zone 'America/Sao_Paulo')::date >= date '2026-10-01'
                         THEN 4.50 ELSE 4.00 END) * pi.quantidade) AS liquido_total,
             CASE WHEN SUM(pi.quantidade) = 0 THEN 0
                  ELSE SUM(pi.receita) / SUM(pi.quantidade) END AS preco_medio
      FROM public.pedido_itens pi
      WHERE pi.data_criacao_pedido >= now() - make_interval(days => %L::int)
        AND pi.status_pedido NOT IN ('UNPAID','CANCELLED')
      GROUP BY pi.item_id, pi.model_id
    ),
    base AS (
      SELECT
        p.item_id,
        p.model_id,
        p.sku,
        p.produto,
        p.variacao,
        p.preco_atual,
        p.estoque_disponivel,
        COALESCE(v.vendidos, 0)::bigint AS vendidos_periodo,
        ROUND(COALESCE(v.vendidos,0)::numeric / %L::int, 2) AS media_diaria,
        CASE WHEN COALESCE(v.vendidos,0) = 0 THEN NULL
             ELSE ROUND(p.estoque_disponivel / (v.vendidos::numeric / %L::int), 1)
        END AS dias_de_estoque,
        p.status_item,
        p.imagem_url,
        atual.custo_unitario,
        CASE
          WHEN atual.custo_unitario IS NULL OR v.receita_total IS NULL OR v.receita_total = 0 THEN NULL
          ELSE ROUND(100.0 * (v.liquido_total - atual.custo_unitario * v.vendidos) / v.receita_total, 1)
        END AS margem_pct
      FROM public.produtos p
      LEFT JOIN vendas v ON v.item_id = p.item_id AND v.model_id = p.model_id
      LEFT JOIN LATERAL (
        SELECT pc.custo_unitario
        FROM public.produto_custos pc
        WHERE pc.item_id = p.item_id
          AND pc.model_id = p.model_id
          AND pc.vigencia_fim IS NULL
        ORDER BY pc.vigencia_inicio DESC
        LIMIT 1
      ) atual ON true
    )
    SELECT * FROM base ORDER BY %s
  $f$, p_dias, p_dias, p_dias, v_order);
END;
$function$;
