-- ---------- produtos_devolucoes ----------
-- Devoluções por produto, pra sub-aba "Devoluções" em Produtos. Usa o mesmo
-- sinal já usado no financeiro e no estoque (pedidos/pedido_itens.status =
-- 'TO_RETURN') — é o status que a Shopee marca quando o comprador ABRE uma
-- solicitação de devolução/reembolso no pedido, não necessariamente quando
-- ela é concluída (a Shopee não expõe isso separado aqui hoje). Mesma
-- convenção de "devolvido" já usada em dashboard_kpis_periodo etc.
create or replace function public.produtos_devolucoes(
  p_de date, p_ate date, p_marketplace text default null, p_loja_id bigint default null
)
returns table(
  item_id bigint, model_id bigint, sku text, produto text, variacao text, imagem_url text,
  qtd_vendida bigint, qtd_devolvida bigint, valor_devolvido numeric, taxa_devolucao numeric
)
language sql stable set search_path to 'public'
as $function$
  -- Vendidos aqui inclui quem depois teve devolução aberta (TO_RETURN) de
  -- propósito: é a base certa pra calcular a taxa de devolução (devolvido
  -- sobre o total que de fato foi vendido, não sobre só o que "ficou").
  -- item_id é interno de cada loja (vendedor) na Shopee — pode colidir entre
  -- lojas diferentes, então o agrupamento e o join com produtos sempre levam
  -- loja_id junto, mesmo com "todas as lojas" selecionado.
  WITH vendidos AS (
    SELECT pi.loja_id, pi.item_id, pi.model_id, SUM(pi.quantidade)::bigint AS qtd
    FROM public.pedido_itens pi
    WHERE (pi.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate
      AND pi.status_pedido NOT IN ('UNPAID', 'CANCELLED')
      AND (p_marketplace IS NULL OR pi.marketplace = p_marketplace)
      AND (p_loja_id IS NULL OR pi.loja_id = p_loja_id)
    GROUP BY pi.loja_id, pi.item_id, pi.model_id
  ),
  devolvidos AS (
    SELECT
      pi.loja_id, pi.item_id, pi.model_id,
      SUM(pi.quantidade)::bigint AS qtd,
      COALESCE(SUM(pi.receita), 0) AS valor
    FROM public.pedido_itens pi
    WHERE (pi.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN p_de AND p_ate
      AND pi.status_pedido = 'TO_RETURN'
      AND (p_marketplace IS NULL OR pi.marketplace = p_marketplace)
      AND (p_loja_id IS NULL OR pi.loja_id = p_loja_id)
    GROUP BY pi.loja_id, pi.item_id, pi.model_id
  )
  SELECT
    d.item_id, d.model_id,
    COALESCE(p.sku, ''), COALESCE(p.produto, 'Item ' || d.item_id::text), p.variacao, p.imagem_url,
    COALESCE(v.qtd, 0)::bigint,
    d.qtd,
    ROUND(d.valor, 2),
    CASE WHEN COALESCE(v.qtd, 0) = 0 THEN 0
         ELSE ROUND(100.0 * d.qtd / v.qtd, 2)
    END
  FROM devolvidos d
  LEFT JOIN vendidos v ON v.loja_id = d.loja_id AND v.item_id = d.item_id AND v.model_id = d.model_id
  LEFT JOIN public.produtos p ON p.loja_id = d.loja_id AND p.item_id = d.item_id AND p.model_id = d.model_id
  ORDER BY d.qtd DESC;
$function$;

revoke all on function public.produtos_devolucoes(date, date, text, bigint) from public, anon;
grant execute on function public.produtos_devolucoes(date, date, text, bigint) to authenticated;
