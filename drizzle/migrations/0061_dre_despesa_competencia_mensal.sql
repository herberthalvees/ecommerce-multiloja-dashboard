ALTER TABLE public.despesas_fixas ADD COLUMN competencia date;
ALTER TABLE public.despesas_fixas ADD CONSTRAINT despesas_fixas_competencia_primeiro_dia CHECK (competencia IS NULL OR extract(day FROM competencia)=1);
COMMENT ON COLUMN public.despesas_fixas.competencia IS 'NULL: despesa recorrente. Primeiro dia do mes: despesa exclusiva daquela competencia.';
DO $migration$
DECLARE original text; atualizado text;
BEGIN
  SELECT pg_get_functiondef('public.dre_mensal_vivo(integer,integer,bigint)'::regprocedure) INTO original;
  atualizado := replace(original, 'where df.ativa = true', 'where df.ativa = true and (df.competencia is null or df.competencia = make_date(p_ano, p_mes, 1))');
  IF atualizado = original THEN RAISE EXCEPTION 'Filtro de despesas de dre_mensal_vivo nao encontrado'; END IF;
  EXECUTE atualizado;
  SELECT pg_get_functiondef('public.dre_mensal_impl(integer,integer)'::regprocedure) INTO original;
  atualizado := replace(original, 'from public.despesas_fixas where ativa = true', 'from public.despesas_fixas where ativa = true and (competencia is null or competencia = date_trunc(''month'', %1$L::timestamptz at time zone ''America/Sao_Paulo'')::date)');
  IF atualizado = original THEN RAISE EXCEPTION 'Filtro de despesas de dre_mensal_impl nao encontrado'; END IF;
  EXECUTE atualizado;
END $migration$;