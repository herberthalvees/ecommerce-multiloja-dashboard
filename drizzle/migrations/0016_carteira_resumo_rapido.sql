CREATE INDEX IF NOT EXISTS idx_carteira_moneyin_order ON public.carteira_transacoes (order_sn, loja_id) WHERE fluxo = 'MONEY_IN';
CREATE INDEX IF NOT EXISTS idx_carteira_loja_data_cob ON public.carteira_transacoes (loja_id, data_transacao DESC, transaction_id DESC) INCLUDE (saldo_apos, valor, fluxo, withdrawal_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_transito_cob ON public.pedidos (loja_id) INCLUDE (order_sn, valor_liquido) WHERE valor_liquido IS NOT NULL AND status NOT IN ('UNPAID','CANCELLED');

CREATE OR REPLACE FUNCTION public.carteira_resumo_impl(p_de date, p_ate date, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(saldo_atual numeric, saldo_em timestamp with time zone, entradas numeric, saidas numeric, saques numeric, em_transito numeric, pedidos_em_transito bigint)
 LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  with demo as (select public.eh_demo() as d),
  lojas_alvo as (
    select l.id from public.lojas l, demo
    where (case when demo.d then l.id = 999
                when p_loja_id is null then l.id <> 999
                else l.id = p_loja_id end)
  ),
  ultimo as (
    select u.saldo_apos, u.data_transacao
    from lojas_alvo la
    cross join lateral (
      select c.saldo_apos, c.data_transacao from public.carteira_transacoes c
      where c.loja_id = la.id
      order by c.data_transacao desc, c.transaction_id desc limit 1
    ) u
  ),
  periodo as (
    select
      coalesce(sum(valor) filter (where fluxo = 'MONEY_IN'), 0) as ent,
      coalesce(sum(abs(valor)) filter (where fluxo = 'MONEY_OUT'), 0) as sai,
      coalesce(sum(abs(valor)) filter (where withdrawal_id is not null and withdrawal_id > 0), 0) as saq
    from public.carteira_transacoes
    where loja_id in (select id from lojas_alvo)
      and data_transacao >= (p_de::timestamp at time zone 'America/Sao_Paulo')
      and data_transacao < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
  ),
  transito as (
    select coalesce(sum(p.valor_liquido), 0) as valor, count(*)::bigint as qtd
    from public.pedidos p
    where p.valor_liquido is not null
      and p.status not in ('UNPAID', 'CANCELLED')
      and p.loja_id in (select id from lojas_alvo)
      and not exists (
        select 1 from public.carteira_transacoes c
        where c.order_sn = p.order_sn and c.fluxo = 'MONEY_IN' and c.loja_id = p.loja_id
      )
  )
  select
    (select sum(saldo_apos) from ultimo),
    (select max(data_transacao) from ultimo),
    (select ent from periodo), (select sai from periodo), (select saq from periodo),
    (select valor from transito), (select qtd from transito);
$function$;