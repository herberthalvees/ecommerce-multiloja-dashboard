CREATE OR REPLACE FUNCTION public.estoque_validar_novo_item()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.nome IS NULL OR length(btrim(NEW.nome)) = 0 OR length(NEW.nome) > 200 THEN RAISE EXCEPTION 'Informe um título válido (até 200 caracteres)'; END IF;
  IF NEW.descricao IS NULL OR length(btrim(NEW.descricao)) = 0 OR length(NEW.descricao) > 2000 THEN RAISE EXCEPTION 'Informe a descrição (até 2000 caracteres)'; END IF;
  IF NEW.imagem_url IS NULL OR NEW.imagem_url !~* '^https?://[^[:space:]/]+[^[:space:]]*$' OR length(NEW.imagem_url) > 2048 THEN RAISE EXCEPTION 'Informe uma URL de imagem válida'; END IF;
  IF NEW.unidade IS NULL OR length(btrim(NEW.unidade)) = 0 OR length(NEW.unidade) > 20 THEN RAISE EXCEPTION 'Informe a unidade'; END IF;
  IF NEW.saldo IS NULL OR NEW.saldo < 0 OR NEW.saldo::text IN ('NaN', 'Infinity', '-Infinity') THEN RAISE EXCEPTION 'Informe um estoque atual válido, zero ou maior'; END IF;
  IF NEW.unidades_por_caixa IS NULL OR NEW.unidades_por_caixa <= 0 OR NEW.unidades_por_caixa::text IN ('NaN', 'Infinity', '-Infinity') THEN RAISE EXCEPTION 'Informe a quantidade por caixa, maior que zero'; END IF;
  NEW.estoque_minimo := NEW.unidades_por_caixa;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.estoque_validar_novo_item() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER estoque_validar_novo_item BEFORE INSERT ON public.estoque_itens FOR EACH ROW EXECUTE FUNCTION public.estoque_validar_novo_item();
COMMENT ON FUNCTION public.estoque_validar_novo_item() IS 'Validates new registrations only; existing records, updates, movements and links remain unchanged.';
DO $$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('public.estoque_cadastrar_produto(text,bigint,text,text,numeric,numeric,jsonb)'::regprocedure) INTO definition;
  definition := replace(definition, 'IF p_quantidade < 0 THEN', 'IF p_quantidade IS NULL OR p_quantidade < 0 OR p_quantidade::text IN (''NaN'', ''Infinity'', ''-Infinity'') THEN');
  EXECUTE definition;
END;
$$;
COMMENT ON TABLE public.estoque_caixas IS 'DEPRECATED: predefined box entry removed from the interface at user request; existing compositions retained.';
COMMENT ON TABLE public.estoque_caixa_itens IS 'DEPRECATED: predefined box entry removed from the interface at user request; existing composition items retained.';