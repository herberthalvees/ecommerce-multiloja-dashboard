DO $do$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.dre_variaveis_detalhe(integer,integer,bigint)'::regprocedure) INTO d;
  d := replace(d, 'if not public.eh_owner() then', 'if not public.eh_owner_ou_service_role() then');
  EXECUTE d;
END $do$;

CREATE OR REPLACE FUNCTION public.dre_fechar_mes(p_ano integer, p_mes integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l record; n integer := 0;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  FOR l IN SELECT id FROM public.lojas LOOP
    INSERT INTO public.dre_fechamentos (loja_id, mes, linhas)
    SELECT l.id, make_date(p_ano, p_mes, 1), to_jsonb(v) FROM public.dre_mensal_vivo(p_ano, p_mes, l.id) v
    ON CONFLICT (loja_id, mes) DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.dre_fechar_mes(integer,integer) FROM PUBLIC, anon, authenticated;