-- ============================================================
-- Corrige dois problemas reais encontrados na aba Pedidos:
--
-- 1) "Frete" mostrava o valor BRUTO cobrado pela transportadora
--    (pedidos.frete_real), sem descontar o reembolso que a Shopee
--    paga quando subsidia frete grátis (shopee_shipping_rebate do
--    escrow) — inflando o frete exibido, às vezes acima do próprio
--    valor do pedido.
-- 2) "Lucro" nunca usava pedidos.valor_liquido (o valor líquido real
--    que a Shopee repassa, equivalente à "Renda estimada do pedido"
--    do seller center) — era reconstruído manualmente a partir de
--    comissao+taxa_servico+taxa_transacao, ignorando cupom/desconto
--    e outros ajustes que já vêm embutidos no valor_liquido.
--
-- Agora: quando o escrow já sincronizou (tem_escrow) e valor_liquido
-- não é nulo, o lucro usa valor_liquido diretamente. Antes de
-- sincronizar, mantém a estimativa anterior (front-end já sinaliza
-- esses casos com "*" via tem_escrow = false).
-- ============================================================

alter table public.pedidos add column if not exists frete_rebate numeric;

create or replace function public.aplicar_escrow(p_dados jsonb, p_loja_id bigint)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.pedidos p
  set
    valor_liquido = nullif(d->>'valor_liquido', '')::numeric,
    comissao = nullif(d->>'comissao', '')::numeric,
    taxa_servico = nullif(d->>'taxa_servico', '')::numeric,
    taxa_transacao = nullif(d->>'taxa_transacao', '')::numeric,
    frete_rebate = nullif(d->>'frete_rebate', '')::numeric,
    escrow_payload = d->'payload',
    escrow_atualizado_em = now(),
    updated_at = now()
  from jsonb_array_elements(p_dados) as d
  where p.order_sn = d->>'order_sn' and p.loja_id = p_loja_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- pedidos_detalhe_impl ----------
create or replace function public.pedidos_detalhe_impl(
  p_de date, p_ate date, p_offset integer default 0, p_limite integer default 50,
  p_busca text default null, p_status text default null, p_marketplace text default null,
  p_loja_id bigint default null
)
returns table (
  total_linhas bigint, order_sn text, data_pedido timestamptz, status text,
  produto text, sku text, imagem_url text, quantidade integer, valor numeric,
  tarifa numeric, frete_vendedor numeric, custo numeric, imposto numeric,
  lucro numeric, margem_pct numeric, comprador text, tem_escrow boolean
)
language sql stable set search_path to 'public'
as $$
  with cfg as (
    select coalesce(max(aliquota_imposto), 0) / 100.0 as aliq from public.config
  ),
  lim as (
    select (p_de::timestamp at time zone 'America/Sao_Paulo') as ini_ts,
           ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo') as fim_ts
  ),
  pedidos_filtrados as materialized (
    select p.order_sn, p.data_criacao_pedido, p.status, p.comprador_username,
           (p.comissao is not null) as tem_escrow,
           coalesce(p.comissao,0)+coalesce(p.taxa_servico,0)+coalesce(p.taxa_transacao,0) as taxa_pedido,
           greatest(coalesce(p.frete_real,0) - coalesce(p.frete_rebate,0), 0) as frete_pedido,
           p.valor_liquido as valor_liquido_pedido
    from public.pedidos p, lim l
    where p.data_criacao_pedido >= l.ini_ts and p.data_criacao_pedido < l.fim_ts
      and (p_status is null or p.status = p_status)
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (p_loja_id is null or p.loja_id = p_loja_id)
      and (
        p_busca is null
        or p.order_sn ilike '%'||p_busca||'%'
        or p.comprador_username ilike '%'||p_busca||'%'
        or exists (
          select 1 from public.pedido_itens pi2
          where pi2.order_sn = p.order_sn
            and (pi2.sku ilike '%'||p_busca||'%' or pi2.produto ilike '%'||p_busca||'%')
        )
      )
  ),
  contagem as (select count(*) as total from pedidos_filtrados),
  pagina as (
    select * from pedidos_filtrados
    order by data_criacao_pedido desc, order_sn
    offset p_offset limit p_limite
  ),
  itens_pagina as (
    select pg.*, pic.produto, pic.sku, pic.item_id, pic.model_id, pic.quantidade,
           pic.receita, pic.custo_total,
           pic.receita / nullif(sum(pic.receita) over (partition by pg.order_sn), 0) as fatia
    from pagina pg
    join public.pedido_itens_custeado pic on pic.order_sn = pg.order_sn
  ),
  calc as (
    select ip.*,
      case
        when ip.tem_escrow and ip.valor_liquido_pedido is not null then
          ip.valor_liquido_pedido * coalesce(ip.fatia,1)
          - coalesce(ip.custo_total,0) - ip.receita*(select aliq from cfg)
        else
          ip.receita - (ip.taxa_pedido * coalesce(ip.fatia,1))
          - coalesce(ip.custo_total,0) - ip.receita*(select aliq from cfg)
      end as lucro_calc
    from itens_pagina ip
  )
  select
    (select total from contagem)::bigint,
    c.order_sn, c.data_criacao_pedido, c.status, c.produto, c.sku,
    pr.imagem_url, c.quantidade,
    round(c.receita,2),
    round(c.taxa_pedido * coalesce(c.fatia,1),2),
    round(c.frete_pedido * coalesce(c.fatia,1),2),
    round(c.custo_total,2),
    round(c.receita * (select aliq from cfg),2),
    round(c.lucro_calc, 2),
    case when c.receita=0 then null else round(100.0*c.lucro_calc/c.receita,1) end,
    c.comprador_username,
    c.tem_escrow
  from calc c
  left join public.produtos pr on pr.item_id = c.item_id and pr.model_id = c.model_id
  order by c.data_criacao_pedido desc, c.order_sn;
$$;

-- ---------- pedidos_detalhe_totais_impl ----------
create or replace function public.pedidos_detalhe_totais_impl(
  p_de date, p_ate date, p_busca text default null, p_status text default null,
  p_marketplace text default null, p_loja_id bigint default null
)
returns table (
  linhas bigint, valor numeric, tarifa numeric, frete_vendedor numeric,
  custo numeric, imposto numeric, lucro numeric, linhas_estimadas bigint
)
language sql stable set search_path to 'public'
as $$
  with cfg as (
    select coalesce(max(aliquota_imposto), 0) / 100.0 as aliq from public.config
  ),
  lim as (
    select (p_de::timestamp at time zone 'America/Sao_Paulo') as ini_ts,
           ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo') as fim_ts
  ),
  base as (
    select
      pic.receita, pic.custo_total, pic.quantidade, p.status,
      (p.comissao is not null) as tem_escrow,
      coalesce(p.comissao,0)+coalesce(p.taxa_servico,0)+coalesce(p.taxa_transacao,0) as taxa_pedido,
      greatest(coalesce(p.frete_real,0) - coalesce(p.frete_rebate,0), 0) as frete_pedido,
      p.valor_liquido as valor_liquido_pedido,
      pic.receita / nullif(sum(pic.receita) over (partition by pic.order_sn), 0) as fatia
    from public.pedidos p
    join public.pedido_itens_custeado pic on pic.order_sn = p.order_sn
    cross join lim l
    where p.data_criacao_pedido >= l.ini_ts and p.data_criacao_pedido < l.fim_ts
      and (p_status is null or p.status = p_status)
      and (p_marketplace is null or p.marketplace = p_marketplace)
      and (p_loja_id is null or p.loja_id = p_loja_id)
      and (
        p_busca is null
        or p.order_sn ilike '%' || p_busca || '%'
        or pic.sku ilike '%' || p_busca || '%'
        or pic.produto ilike '%' || p_busca || '%'
        or p.comprador_username ilike '%' || p_busca || '%'
      )
  )
  select
    count(*)::bigint,
    round(coalesce(sum(b.receita), 0), 2),
    round(coalesce(sum(b.taxa_pedido * coalesce(b.fatia, 1)), 0), 2),
    round(coalesce(sum(b.frete_pedido * coalesce(b.fatia, 1)), 0), 2),
    round(coalesce(sum(b.custo_total), 0), 2),
    round(coalesce(sum(b.receita * (select aliq from cfg)), 0), 2),
    round(coalesce(sum(
      case
        when b.status in ('UNPAID','CANCELLED','TO_RETURN') then 0
        when b.tem_escrow and b.valor_liquido_pedido is not null then
          b.valor_liquido_pedido * coalesce(b.fatia,1)
          - coalesce(b.custo_total,0) - b.receita * (select aliq from cfg)
        else
          b.receita - (b.taxa_pedido * coalesce(b.fatia,1))
          - coalesce(b.custo_total,0) - b.receita * (select aliq from cfg)
      end
    ), 0), 2),
    count(*) filter (
      where not b.tem_escrow and b.status not in ('UNPAID','CANCELLED','TO_RETURN')
    )::bigint
  from base b;
$$;
