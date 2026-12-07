CREATE TABLE public.estoque_caixas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.estoque_caixas TO authenticated;
GRANT ALL ON public.estoque_caixas TO service_role;

ALTER TABLE public.estoque_caixas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner admins manage estoque_caixas"
ON public.estoque_caixas
FOR ALL
TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner()))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner()));

CREATE TABLE public.estoque_caixa_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caixa_id uuid NOT NULL REFERENCES public.estoque_caixas(id) ON DELETE CASCADE,
  estoque_item_id uuid NOT NULL REFERENCES public.estoque_itens(id) ON DELETE RESTRICT,
  sku text NOT NULL,
  quantidade numeric NOT NULL CHECK (quantidade > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (caixa_id, estoque_item_id, sku)
);

CREATE INDEX estoque_caixa_itens_caixa_idx ON public.estoque_caixa_itens (caixa_id);
CREATE INDEX estoque_caixa_itens_estoque_item_idx ON public.estoque_caixa_itens (estoque_item_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.estoque_caixa_itens TO authenticated;
GRANT ALL ON public.estoque_caixa_itens TO service_role;

ALTER TABLE public.estoque_caixa_itens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner admins manage estoque_caixa_itens"
ON public.estoque_caixa_itens
FOR ALL
TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner()))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner()));

CREATE OR REPLACE FUNCTION public.estoque_caixas_listar()
RETURNS TABLE(id uuid, nome text, ativo boolean, itens jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.nome, c.ativo,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ci.id,
        'estoque_item_id', ci.estoque_item_id,
        'sku', ci.sku,
        'quantidade', ci.quantidade,
        'item_nome', e.nome
      ) ORDER BY ci.sku, ci.id)
      FROM public.estoque_caixa_itens ci
      JOIN public.estoque_itens e ON e.id = ci.estoque_item_id
      WHERE ci.caixa_id = c.id
    ), '[]'::jsonb) AS itens
  FROM public.estoque_caixas c
  WHERE (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    AND (select public.eh_owner())
  ORDER BY c.ativo DESC, c.nome, c.id;
$$;

REVOKE ALL ON FUNCTION public.estoque_caixas_listar() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_caixas_listar() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.estoque_caixa_salvar(
  p_caixa_id uuid,
  p_nome text,
  p_itens jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caixa_id uuid;
  v_item jsonb;
  v_estoque_item_id uuid;
  v_sku text;
  v_quantidade numeric;
BEGIN
  IF NOT ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner())) THEN
    RAISE EXCEPTION 'não autorizado';
  END IF;

  IF NULLIF(BTRIM(p_nome), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o nome da caixa';
  END IF;

  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Adicione pelo menos um SKU à composição';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens)
  LOOP
    BEGIN
      v_estoque_item_id := (v_item ->> 'estoque_item_id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Item de estoque inválido na composição';
    END;
    v_sku := NULLIF(BTRIM(v_item ->> 'sku'), '');
    v_quantidade := (v_item ->> 'quantidade')::numeric;

    IF v_estoque_item_id IS NULL OR v_sku IS NULL THEN
      RAISE EXCEPTION 'Cada linha precisa ter um SKU vinculado ao estoque';
    END IF;
    IF v_quantidade IS NULL OR v_quantidade <= 0 THEN
      RAISE EXCEPTION 'Informe uma quantidade maior que zero para %', COALESCE(v_sku, 'cada SKU');
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.estoque_itens e
      WHERE e.id = v_estoque_item_id
        AND e.ativo
        AND (
          BTRIM(e.sku_referencia) = v_sku
          OR EXISTS (
            SELECT 1
            FROM public.estoque_vinculos v
            JOIN public.produtos p
              ON p.item_id = v.item_id
             AND p.model_id = v.model_id
             AND p.marketplace = v.marketplace
            WHERE v.estoque_item_id = e.id
              AND v.ativo
              AND BTRIM(p.sku) = v_sku
          )
        )
    ) THEN
      RAISE EXCEPTION 'O SKU % não está vinculado ao item de estoque informado', v_sku;
    END IF;
  END LOOP;

  IF p_caixa_id IS NULL THEN
    INSERT INTO public.estoque_caixas (nome)
    VALUES (BTRIM(p_nome))
    RETURNING id INTO v_caixa_id;
  ELSE
    UPDATE public.estoque_caixas
    SET nome = BTRIM(p_nome), updated_at = now()
    WHERE id = p_caixa_id
    RETURNING id INTO v_caixa_id;
    IF v_caixa_id IS NULL THEN
      RAISE EXCEPTION 'Caixa não encontrada';
    END IF;
    DELETE FROM public.estoque_caixa_itens WHERE caixa_id = v_caixa_id;
  END IF;

  INSERT INTO public.estoque_caixa_itens (caixa_id, estoque_item_id, sku, quantidade)
  SELECT v_caixa_id,
    (value ->> 'estoque_item_id')::uuid,
    BTRIM(value ->> 'sku'),
    (value ->> 'quantidade')::numeric
  FROM jsonb_array_elements(p_itens);

  RETURN v_caixa_id;
END;
$$;

REVOKE ALL ON FUNCTION public.estoque_caixa_salvar(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_caixa_salvar(uuid, text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.estoque_entrada_caixa(
  p_caixa_id uuid,
  p_numero_caixas numeric,
  p_quantidades jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text;
  v_item record;
  v_itens integer := 0;
  v_unidades numeric := 0;
BEGIN
  IF NOT ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) AND (select public.eh_owner())) THEN
    RAISE EXCEPTION 'não autorizado';
  END IF;

  IF p_numero_caixas IS NULL OR p_numero_caixas <= 0 THEN
    RAISE EXCEPTION 'Informe um número de caixas maior que zero';
  END IF;
  IF jsonb_typeof(p_quantidades) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Quantidades revisadas inválidas';
  END IF;

  SELECT c.nome INTO v_nome
  FROM public.estoque_caixas c
  WHERE c.id = p_caixa_id AND c.ativo;
  IF v_nome IS NULL THEN
    RAISE EXCEPTION 'Caixa não encontrada ou inativa';
  END IF;

  FOR v_item IN
    SELECT ci.estoque_item_id,
      SUM(COALESCE((p_quantidades ->> ci.id::text)::numeric, ci.quantidade * p_numero_caixas)) AS quantidade,
      STRING_AGG(ci.sku, ', ' ORDER BY ci.sku) AS skus
    FROM public.estoque_caixa_itens ci
    WHERE ci.caixa_id = p_caixa_id
    GROUP BY ci.estoque_item_id
  LOOP
    IF v_item.quantidade IS NULL OR v_item.quantidade < 0 THEN
      RAISE EXCEPTION 'As quantidades da entrada não podem ser negativas';
    END IF;
    IF v_item.quantidade > 0 THEN
      PERFORM public.estoque_movimentar(
        v_item.estoque_item_id,
        v_item.quantidade,
        'entrada',
        FORMAT('Entrada por caixa "%s" · %s caixa(s) · %s', v_nome, p_numero_caixas, v_item.skus)
      );
      v_itens := v_itens + 1;
      v_unidades := v_unidades + v_item.quantidade;
    END IF;
  END LOOP;

  IF v_itens = 0 THEN
    RAISE EXCEPTION 'Informe uma quantidade maior que zero para pelo menos um SKU';
  END IF;

  RETURN jsonb_build_object(
    'caixa_id', p_caixa_id,
    'numero_caixas', p_numero_caixas,
    'itens_atualizados', v_itens,
    'unidades', v_unidades
  );
END;
$$;

REVOKE ALL ON FUNCTION public.estoque_entrada_caixa(uuid, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estoque_entrada_caixa(uuid, numeric, jsonb) TO authenticated, service_role;

COMMENT ON TABLE public.estoque_caixas IS 'Composições predefinidas de caixas para entrada de estoque; não contém saldos.';
COMMENT ON TABLE public.estoque_caixa_itens IS 'SKUs e quantidades por caixa, vinculados ao ID interno fixo do item físico.';
COMMENT ON FUNCTION public.estoque_entrada_caixa(uuid, numeric, jsonb) IS 'Entrada atômica por caixa predefinida; usa estoque_movimentar e preserva o saldo físico compartilhado.';