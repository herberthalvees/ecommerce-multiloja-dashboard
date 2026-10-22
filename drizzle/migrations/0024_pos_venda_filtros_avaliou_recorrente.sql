-- Pós-venda: filtros novos
-- 1) avaliacao = 'avaliou' -> clientes que já deram nota (qualquer nota)
-- 2) recorrente = true -> clientes com mais de 1 pedido válido
-- 3) pv_contatos_lista ganha _so_avaliaram e _so_recorrentes para a aba Contatos

CREATE OR REPLACE FUNCTION public.pv_publico(_f jsonb)
RETURNS TABLE (
  comprador text,
  to_id text,
  conversation_id text,
  pedidos bigint,
  total_gasto numeric,
  ultimo_em timestamptz,
  ultimo_ticket numeric,
  ultimo_produto text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH agg AS (
    SELECT
      p.comprador_username AS comprador,
      count(*)::bigint AS pedidos,
      sum(coalesce(p.valor_total, 0)) AS total_gasto,
      max(p.data_criacao_pedido) AS ultimo_em
    FROM public.pedidos p
    WHERE p.comprador_username IS NOT NULL
      AND p.status NOT IN ('UNPAID', 'CANCELLED', 'TO_RETURN')
      AND ((_f->>'data_de') IS NULL OR p.data_criacao_pedido >= (_f->>'data_de')::timestamptz)
      AND ((_f->>'data_ate') IS NULL OR p.data_criacao_pedido < (((_f->>'data_ate')::date) + 1)::timestamptz)
      AND ((_f->>'sku') IS NULL OR EXISTS (
        SELECT 1 FROM public.pedido_itens i
        WHERE i.order_sn = p.order_sn
          AND (i.sku ILIKE '%' || (_f->>'sku') || '%' OR i.produto ILIKE '%' || (_f->>'sku') || '%')
      ))
    GROUP BY 1
  ), enriquecido AS (
    SELECT
      a.comprador,
      a.pedidos,
      a.total_gasto,
      a.ultimo_em,
      u.valor_total AS ultimo_ticket,
      (SELECT i.produto FROM public.pedido_itens i WHERE i.order_sn = u.order_sn ORDER BY i.receita DESC NULLS LAST LIMIT 1) AS ultimo_produto
    FROM agg a
    LEFT JOIN LATERAL (
      SELECT p2.order_sn, p2.valor_total
      FROM public.pedidos p2
      WHERE p2.comprador_username = a.comprador
        AND p2.status NOT IN ('UNPAID', 'CANCELLED', 'TO_RETURN')
      ORDER BY p2.data_criacao_pedido DESC NULLS LAST
      LIMIT 1
    ) u ON true
  )
  SELECT
    e.comprador,
    c.to_id,
    c.conversation_id,
    e.pedidos,
    e.total_gasto,
    e.ultimo_em,
    e.ultimo_ticket,
    e.ultimo_produto
  FROM enriquecido e
  LEFT JOIN public.pv_contatos c ON lower(c.comprador_username) = lower(e.comprador)
  WHERE ((_f->>'pedidos_min') IS NULL OR e.pedidos >= (_f->>'pedidos_min')::int)
    AND ((_f->>'pedidos_max') IS NULL OR e.pedidos <= (_f->>'pedidos_max')::int)
    AND (NOT coalesce((_f->>'recorrente')::boolean, false) OR e.pedidos >= 2)
    AND ((_f->>'gasto_min') IS NULL OR e.total_gasto >= (_f->>'gasto_min')::numeric)
    AND ((_f->>'ticket_min') IS NULL OR coalesce(e.ultimo_ticket, 0) >= (_f->>'ticket_min')::numeric)
    AND ((_f->>'ticket_max') IS NULL OR coalesce(e.ultimo_ticket, 0) <= (_f->>'ticket_max')::numeric)
    AND ((_f->>'inativo_dias') IS NULL OR e.ultimo_em < now() - ((_f->>'inativo_dias')::int || ' days')::interval)
    AND (
      (_f->>'avaliacao') IS NULL
      OR ((_f->>'avaliacao') = 'avaliou' AND EXISTS (
        SELECT 1 FROM public.avaliacoes av
        JOIN public.pedidos p3 ON p3.order_sn = av.order_sn
        WHERE p3.comprador_username = e.comprador))
      OR ((_f->>'avaliacao') = 'positiva' AND EXISTS (
        SELECT 1 FROM public.avaliacoes av
        JOIN public.pedidos p3 ON p3.order_sn = av.order_sn
        WHERE p3.comprador_username = e.comprador AND av.rating >= 4))
      OR ((_f->>'avaliacao') = 'negativa' AND EXISTS (
        SELECT 1 FROM public.avaliacoes av
        JOIN public.pedidos p3 ON p3.order_sn = av.order_sn
        WHERE p3.comprador_username = e.comprador AND av.rating <= 3))
      OR ((_f->>'avaliacao') = 'sem' AND NOT EXISTS (
        SELECT 1 FROM public.avaliacoes av
        JOIN public.pedidos p3 ON p3.order_sn = av.order_sn
        WHERE p3.comprador_username = e.comprador))
    )
    AND NOT EXISTS (SELECT 1 FROM public.pv_optout o WHERE lower(o.comprador_username) = lower(e.comprador))
    AND NOT EXISTS (
      SELECT 1 FROM public.pv_envios en
      WHERE en.status = 'enviado'
        AND lower(coalesce(en.comprador, '')) = lower(e.comprador)
        AND en.enviado_em > now() - ((coalesce((_f->>'janela_dias')::int, 30))::text || ' days')::interval
    )
$$;

REVOKE ALL ON FUNCTION public.pv_publico(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pv_publico(jsonb) TO service_role;

DROP FUNCTION IF EXISTS public.pv_contatos_lista(text, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.pv_contatos_lista(
  _busca text DEFAULT NULL,
  _janela_dias integer DEFAULT 30,
  _limite integer DEFAULT 50,
  _offset integer DEFAULT 0,
  _so_avaliaram boolean DEFAULT false,
  _so_recorrentes boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _res jsonb;
  _total bigint;
  _janela interval := (greatest(coalesce(_janela_dias, 30), 0)::text || ' days')::interval;
BEGIN
  IF NOT public.eh_owner() THEN RAISE EXCEPTION 'acesso negado'; END IF;

  WITH base AS (
    SELECT
      c.to_id,
      c.conversation_id,
      lower(coalesce(c.comprador_username, c.nome, '')) AS chave,
      coalesce(c.comprador_username, c.nome) AS comprador,
      c.ultima_em
    FROM public.pv_contatos c
    WHERE _busca IS NULL OR _busca = ''
      OR coalesce(c.comprador_username, '') ILIKE '%' || _busca || '%'
      OR coalesce(c.nome, '') ILIKE '%' || _busca || '%'
  ), ped AS (
    SELECT
      lower(pp.comprador_username) AS chave,
      count(*)::bigint AS pedidos,
      sum(coalesce(pp.valor_total, 0)) AS total_gasto,
      max(pp.data_criacao_pedido) AS ultimo_pedido_em,
      (array_agg(pp.valor_total ORDER BY pp.data_criacao_pedido DESC NULLS LAST))[1] AS ultimo_ticket,
      (array_agg(pp.order_sn ORDER BY pp.data_criacao_pedido DESC NULLS LAST))[1] AS ultimo_order_sn
    FROM public.pedidos pp
    JOIN base b ON b.chave = lower(pp.comprador_username)
    WHERE pp.comprador_username IS NOT NULL
      AND pp.status NOT IN ('UNPAID', 'CANCELLED', 'TO_RETURN')
    GROUP BY 1
  ), aval AS (
    SELECT
      lower(coalesce(p3.comprador_username, '')) AS chave,
      round(avg(a.rating)::numeric, 1) AS nota_media,
      count(*)::bigint AS avaliacoes
    FROM public.avaliacoes a
    JOIN public.pedidos p3 ON p3.order_sn = a.order_sn
    JOIN base b ON b.chave = lower(coalesce(p3.comprador_username, ''))
    WHERE a.rating IS NOT NULL
    GROUP BY 1
  ), filtrada AS (
    SELECT b.*, coalesce(p.pedidos, 0) AS pedidos, coalesce(av.avaliacoes, 0) AS avaliacoes
    FROM base b
    LEFT JOIN ped p ON p.chave = b.chave
    LEFT JOIN aval av ON av.chave = b.chave
    WHERE (NOT coalesce(_so_recorrentes, false) OR coalesce(p.pedidos, 0) >= 2)
      AND (NOT coalesce(_so_avaliaram, false) OR coalesce(av.avaliacoes, 0) >= 1)
  ), contatos_camp AS (
    SELECT lower(coalesce(en.comprador, '')) AS chave, max(en.enviado_em) AS em
    FROM public.pv_envios en
    WHERE en.status = 'enviado'
    GROUP BY 1
  ), contatos_man AS (
    SELECT m.to_id, lower(coalesce(m.comprador, '')) AS chave, m.created_at AS em
    FROM public.pv_envios_manuais m
    WHERE m.ok
  ), pagina AS (
    SELECT
      b.to_id,
      b.conversation_id,
      b.chave,
      b.comprador,
      b.ultima_em,
      coalesce(p.pedidos, 0) AS pedidos,
      coalesce(p.total_gasto, 0) AS total_gasto,
      p.ultimo_pedido_em,
      p.ultimo_ticket,
      p.ultimo_order_sn,
      av.nota_media,
      coalesce(av.avaliacoes, 0) AS avaliacoes,
      greatest(
        (SELECT cc.em FROM contatos_camp cc WHERE cc.chave = b.chave),
        (SELECT max(cm.em) FROM contatos_man cm WHERE cm.to_id = b.to_id OR (b.chave <> '' AND cm.chave = b.chave))
      ) AS ultimo_contato_em,
      EXISTS (SELECT 1 FROM public.pv_optout o WHERE lower(o.comprador_username) = b.chave) AS optout
    FROM filtrada b
    LEFT JOIN ped p ON p.chave = b.chave
    LEFT JOIN aval av ON av.chave = b.chave
    ORDER BY coalesce(p.total_gasto, 0) DESC NULLS LAST, b.ultima_em DESC NULLS LAST
    LIMIT greatest(coalesce(_limite, 50), 1)
    OFFSET greatest(coalesce(_offset, 0), 0)
  )
  SELECT count(*)::bigint INTO _total FROM filtrada;

  WITH base AS (
    SELECT
      c.to_id,
      c.conversation_id,
      lower(coalesce(c.comprador_username, c.nome, '')) AS chave,
      coalesce(c.comprador_username, c.nome) AS comprador,
      c.ultima_em
    FROM public.pv_contatos c
    WHERE _busca IS NULL OR _busca = ''
      OR coalesce(c.comprador_username, '') ILIKE '%' || _busca || '%'
      OR coalesce(c.nome, '') ILIKE '%' || _busca || '%'
  ), ped AS (
    SELECT
      lower(pp.comprador_username) AS chave,
      count(*)::bigint AS pedidos,
      sum(coalesce(pp.valor_total, 0)) AS total_gasto,
      max(pp.data_criacao_pedido) AS ultimo_pedido_em,
      (array_agg(pp.valor_total ORDER BY pp.data_criacao_pedido DESC NULLS LAST))[1] AS ultimo_ticket,
      (array_agg(pp.order_sn ORDER BY pp.data_criacao_pedido DESC NULLS LAST))[1] AS ultimo_order_sn
    FROM public.pedidos pp
    JOIN base b ON b.chave = lower(pp.comprador_username)
    WHERE pp.comprador_username IS NOT NULL
      AND pp.status NOT IN ('UNPAID', 'CANCELLED', 'TO_RETURN')
    GROUP BY 1
  ), aval AS (
    SELECT
      lower(coalesce(p3.comprador_username, '')) AS chave,
      round(avg(a.rating)::numeric, 1) AS nota_media,
      count(*)::bigint AS avaliacoes
    FROM public.avaliacoes a
    JOIN public.pedidos p3 ON p3.order_sn = a.order_sn
    JOIN base b ON b.chave = lower(coalesce(p3.comprador_username, ''))
    WHERE a.rating IS NOT NULL
    GROUP BY 1
  ), filtrada AS (
    SELECT b.*
    FROM base b
    LEFT JOIN ped p ON p.chave = b.chave
    LEFT JOIN aval av ON av.chave = b.chave
    WHERE (NOT coalesce(_so_recorrentes, false) OR coalesce(p.pedidos, 0) >= 2)
      AND (NOT coalesce(_so_avaliaram, false) OR coalesce(av.avaliacoes, 0) >= 1)
  ), contatos_camp AS (
    SELECT lower(coalesce(en.comprador, '')) AS chave, max(en.enviado_em) AS em
    FROM public.pv_envios en
    WHERE en.status = 'enviado'
    GROUP BY 1
  ), contatos_man AS (
    SELECT m.to_id, lower(coalesce(m.comprador, '')) AS chave, m.created_at AS em
    FROM public.pv_envios_manuais m
    WHERE m.ok
  ), pagina AS (
    SELECT
      b.to_id,
      b.conversation_id,
      b.chave,
      b.comprador,
      b.ultima_em,
      coalesce(p.pedidos, 0) AS pedidos,
      coalesce(p.total_gasto, 0) AS total_gasto,
      p.ultimo_pedido_em,
      p.ultimo_ticket,
      p.ultimo_order_sn,
      av.nota_media,
      coalesce(av.avaliacoes, 0) AS avaliacoes,
      greatest(
        (SELECT cc.em FROM contatos_camp cc WHERE cc.chave = b.chave),
        (SELECT max(cm.em) FROM contatos_man cm WHERE cm.to_id = b.to_id OR (b.chave <> '' AND cm.chave = b.chave))
      ) AS ultimo_contato_em,
      EXISTS (SELECT 1 FROM public.pv_optout o WHERE lower(o.comprador_username) = b.chave) AS optout
    FROM filtrada b
    LEFT JOIN ped p ON p.chave = b.chave
    LEFT JOIN aval av ON av.chave = b.chave
    ORDER BY coalesce(p.total_gasto, 0) DESC NULLS LAST, b.ultima_em DESC NULLS LAST
    LIMIT greatest(coalesce(_limite, 50), 1)
    OFFSET greatest(coalesce(_offset, 0), 0)
  )
  SELECT coalesce(jsonb_agg(to_jsonb(sub) ORDER BY sub.ord), '[]'::jsonb)
  INTO _res
  FROM (
    SELECT
      row_number() OVER (ORDER BY g.total_gasto DESC NULLS LAST, g.ultima_em DESC NULLS LAST) AS ord,
      g.to_id,
      g.conversation_id,
      g.comprador,
      g.ultima_em,
      g.pedidos,
      g.total_gasto,
      g.ultimo_pedido_em,
      g.ultimo_ticket,
      (SELECT i.produto FROM public.pedido_itens i
        WHERE i.order_sn = g.ultimo_order_sn
        ORDER BY i.receita DESC NULLS LAST LIMIT 1) AS ultimo_produto,
      g.nota_media,
      g.avaliacoes,
      g.ultimo_contato_em,
      g.optout,
      (g.optout OR (g.ultimo_contato_em IS NOT NULL AND g.ultimo_contato_em > now() - _janela)) AS bloqueado
    FROM pagina g
  ) sub;

  RETURN jsonb_build_object('total', _total, 'itens', coalesce(_res, '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.pv_contatos_lista(text, integer, integer, integer, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pv_contatos_lista(text, integer, integer, integer, boolean, boolean) TO authenticated, service_role;