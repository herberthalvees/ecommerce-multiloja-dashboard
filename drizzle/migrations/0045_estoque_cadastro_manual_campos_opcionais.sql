CREATE OR REPLACE FUNCTION public.estoque_validar_novo_item()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.nome IS NULL OR length(btrim(NEW.nome)) = 0 OR length(NEW.nome) > 200 THEN RAISE EXCEPTION 'Informe um SKU válido (até 200 caracteres)'; END IF;
  IF NEW.descricao IS NOT NULL AND length(NEW.descricao) > 2000 THEN RAISE EXCEPTION 'A descrição deve ter até 2000 caracteres'; END IF;
  IF NEW.imagem_url IS NOT NULL AND length(btrim(NEW.imagem_url)) > 0 AND (NEW.imagem_url !~* '^https?://[^[:space:]/]+[^[:space:]]*$' OR length(NEW.imagem_url) > 2048) THEN RAISE EXCEPTION 'Informe uma URL de imagem válida'; END IF;
  IF NEW.unidade IS NULL OR length(btrim(NEW.unidade)) = 0 OR length(NEW.unidade) > 20 THEN RAISE EXCEPTION 'Informe a unidade'; END IF;
  IF NEW.saldo IS NULL OR NEW.saldo < 0 OR NEW.saldo::text IN ('NaN', 'Infinity', '-Infinity') THEN RAISE EXCEPTION 'Informe um estoque atual válido, zero ou maior'; END IF;
  IF NEW.unidades_por_caixa IS NULL OR NEW.unidades_por_caixa <= 0 OR NEW.unidades_por_caixa::text IN ('NaN', 'Infinity', '-Infinity') THEN RAISE EXCEPTION 'Informe a quantidade por caixa, maior que zero'; END IF;
  NEW.estoque_minimo := NEW.unidades_por_caixa;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.estoque_validar_novo_item() FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.estoque_validar_novo_item() IS 'Validates new registrations only with optional description and image; existing records, updates, movements and links remain unchanged.';