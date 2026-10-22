-- A lista de contatos passa a informar a qual loja cada contato pertence
-- (o mesmo comprador pode ter conversa nas duas lojas).
CREATE OR REPLACE FUNCTION public.pv_contatos_lista(
  _busca text DEFAULT NULL,
  _janela_dias integer DEFAULT 30,
  _limite integer DEFAULT 50,
  _offset integer DEFAULT 0,
  _so_avaliaram boolean DEFAULT false,
  _so_recorrentes boolean DEFAULT false,
  _ordem text DEFAULT 'pedidos',
  _direcao text DEFAULT 'desc'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _res jsonb;
  _janela interval := (greatest(coalesce(_janela_dias, 30), 0)::text || ' days')::interval;
  _ord text;
  _dir text;
  _sql text;
BEGIN
  IF NOT public.eh_owner() THEN RAISE EXCEPTION 'acesso negado'; END IF;

  _ord := CASE lower(coalesce(nullif(trim(_ordem), ''), 'pedidos'))
    WHEN 'comprador'         THEN 'comprador'
    WHEN 'pedidos'           THEN 'pedidos'
    WHEN 'total_gasto'       THEN 'total_gasto'
    WHEN 'ultimo_pedido_em'   THEN 'ultimo_pedido_em'
    WHEN 'ultimo_ticket'     THEN 'ultimo_ticket'
    WHEN 'nota_media'        THEN 'nota_media'
    WHEN 'avaliacoes'        THEN 'avaliacoes'
    WHEN 'ultimo_contato_em' THEN 'ultimo_contato_em'
    WHEN 'ultima_em'         THEN 'ultima_em'
    WHEN 'loja_nome'         THEN 'loja_nome'
    ELSE 'pedidos'
  END;
  _dir := CASE WHEN lower(coalesce(nullif(trim(_direcao), ''), 'desc')) = 'asc' THEN 'ASC' ELSE 'DESC' END;

  _sql := $pre$
    WITH base AS (
      SELECT
        c.to_id,
        c.conversation_id,
        c.loja_id,
        coalesce(l.nome, 'Loja ' || c.loja_id) AS loja_nome,
        lower(coalesce(c.comprador_username, c.nome, '')) AS chave,
        coalesce(c.comprador_username, c.nome) AS comprador,
        c.ultima_em
      FROM public.pv_contatos c
      LEFT JOIN public.lojas l ON l.id = c.loja_id
      WHERE $1::text IS NULL OR $1::text = ''
        OR coalesce(c.comprador_username, '') ILIKE '%' || $1::text || '%'
        OR coalesce(c.nome, '') ILIKE '%' || $1::text || '%'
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
        lower(a.comprador) AS chave,
        round(avg(a.rating)::numeric, 1) AS nota_media,
        count(*)::bigint AS avaliacoes
      FROM public.avaliacoes a
      WHERE a.rating IS NOT NULL
        AND a.comprador IS NOT NULL
      GROUP BY 1
    ), filtrada AS (
      SELECT
        b.to_id,
        b.conversation_id,
        b.loja_id,
        b.loja_nome,
        b.chave,
        b.comprador,
        b.ultima_em,
        coalesce(p.pedidos, 0) AS pedidos,
        coalesce(p.total_gasto, 0) AS total_gasto,
        p.ultimo_pedido_em,
        p.ultimo_ticket,
        p.ultimo_order_sn,
        av.nota_media,
        coalesce(av.avaliacoes, 0) AS avaliacoes
      FROM base b
      LEFT JOIN ped p ON p.chave = b.chave
      LEFT JOIN aval av ON av.chave = b.chave
      WHERE (NOT coalesce($4::boolean, false) OR coalesce(p.pedidos, 0) >= 2)
        AND (NOT coalesce($5::boolean, false) OR coalesce(av.avaliacoes, 0) >= 1)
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
        f.*,
        greatest(
          (SELECT cc.em FROM contatos_camp cc WHERE cc.chave = f.chave),
          (SELECT max(cm.em) FROM contatos_man cm WHERE cm.to_id = f.to_id OR (f.chave <> '' AND cm.chave = f.chave))
        ) AS ultimo_contato_em,
        EXISTS (SELECT 1 FROM public.pv_optout o WHERE lower(o.comprador_username) = f.chave) AS optout
      FROM filtrada f
      ORDER BY 
  $pre$
    || _ord || ' ' || _dir || $meio$ NULLS LAST, pedidos DESC, total_gasto DESC NULLS LAST, ultima_em DESC NULLS LAST, to_id
      LIMIT greatest(coalesce($2::int, 50), 1)
      OFFSET greatest(coalesce($3::int, 0), 0)
    ), total AS (
      SELECT count(*)::bigint AS n FROM filtrada
    )
    SELECT jsonb_build_object('total', t.n, 'itens', coalesce((
      SELECT jsonb_agg(to_jsonb(sub) ORDER BY sub.ord)
      FROM (
        SELECT
          row_number() OVER (ORDER BY g.$meio$
    || _ord || ' ' || _dir || $fim$ NULLS LAST, g.pedidos DESC, g.total_gasto DESC NULLS LAST, g.ultima_em DESC NULLS LAST, g.to_id) AS ord,
          g.to_id,
          g.conversation_id,
          g.loja_id,
          g.loja_nome,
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
          (g.optout OR (g.ultimo_contato_em IS NOT NULL AND g.ultimo_contato_em > now() - $6::interval)) AS bloqueado
        FROM pagina g
      ) sub
    ), '[]'::jsonb))
    FROM total t
  $fim$;

  EXECUTE _sql INTO _res
    USING _busca, _limite, _offset, _so_recorrentes, _so_avaliaram, _janela;

  RETURN _res;
END;
$$;

GRANT EXECUTE ON FUNCTION public.pv_contatos_lista(text, integer, integer, integer, boolean, boolean, text, text) TO authenticated;