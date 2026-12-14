-- 1) Cálculo "vivo" (sem checagem de owner, uso interno)
DO $do$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.dre_mensal(integer,integer,bigint)'::regprocedure) INTO d;
  d := replace(d, 'FUNCTION public.dre_mensal(', 'FUNCTION public.dre_mensal_vivo(');
  d := replace(d, 'if not public.eh_owner() then raise exception ''acesso negado''; end if;', '');
  EXECUTE d;
END $do$;
REVOKE ALL ON FUNCTION public.dre_mensal_vivo(integer,integer,bigint) FROM PUBLIC, anon, authenticated;

-- 2) Snapshots imutáveis
CREATE TABLE public.dre_fechamentos (
  loja_id bigint NOT NULL REFERENCES public.lojas(id),
  mes date NOT NULL,
  linhas jsonb NOT NULL,
  fechado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (loja_id, mes)
);
GRANT SELECT ON public.dre_fechamentos TO authenticated;
GRANT ALL ON public.dre_fechamentos TO service_role;
ALTER TABLE public.dre_fechamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner le fechamentos" ON public.dre_fechamentos FOR SELECT TO authenticated USING (public.eh_owner());

CREATE OR REPLACE FUNCTION public.dre_fechamentos_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Mês fechado: a DRE não pode ser alterada'; END $$;
CREATE TRIGGER trg_dre_fechamentos_imutavel BEFORE UPDATE OR DELETE ON public.dre_fechamentos
  FOR EACH ROW EXECUTE FUNCTION public.dre_fechamentos_imutavel();

-- 3) Histórico de mudança de status
CREATE TABLE public.pedidos_status_eventos (
  id bigserial PRIMARY KEY,
  loja_id bigint NOT NULL,
  order_sn text NOT NULL,
  status_de text,
  status_para text,
  ocorrido_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pse_loja_data ON public.pedidos_status_eventos (loja_id, ocorrido_em);
GRANT SELECT ON public.pedidos_status_eventos TO authenticated;
GRANT ALL ON public.pedidos_status_eventos TO service_role;
ALTER TABLE public.pedidos_status_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner le eventos status" ON public.pedidos_status_eventos FOR SELECT TO authenticated USING (public.eh_owner());

CREATE OR REPLACE FUNCTION public.pedidos_registrar_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.pedidos_status_eventos (loja_id, order_sn, status_de, status_para)
    VALUES (NEW.loja_id, NEW.order_sn, OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.pedidos_registrar_status() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_pedidos_status_eventos AFTER UPDATE OF status ON public.pedidos
  FOR EACH ROW EXECUTE FUNCTION public.pedidos_registrar_status();

-- 4) Fechar mês (idempotente)
CREATE OR REPLACE FUNCTION public.dre_fechar_mes(p_ano integer, p_mes integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l record; n integer := 0;
BEGIN
  FOR l IN SELECT id FROM public.lojas LOOP
    INSERT INTO public.dre_fechamentos (loja_id, mes, linhas)
    SELECT l.id, make_date(p_ano, p_mes, 1), to_jsonb(v) FROM public.dre_mensal_vivo(p_ano, p_mes, l.id) v
    ON CONFLICT (loja_id, mes) DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.dre_fechar_mes(integer,integer) FROM PUBLIC, anon, authenticated;

-- 5) DRE contábil
CREATE OR REPLACE FUNCTION public.dre_mensal_contabil(p_ano integer, p_mes integer, p_loja_id bigint DEFAULT NULL)
RETURNS TABLE(receita_bruta numeric, cancelamentos numeric, nao_pagos numeric, estornos_receita numeric,
  receita_liquida numeric, cmv numeric, cmv_pct numeric, estornos_cmv numeric, lucro_bruto numeric, lucro_bruto_pct numeric,
  taxas_marketplace numeric, taxas_pct numeric, estornos_taxas numeric, ads numeric, ads_pct numeric,
  despesas_fixas numeric, despesas_fixas_pct numeric, despesas_variaveis numeric, despesas_variaveis_pct numeric,
  devolucoes numeric, devolucoes_pct numeric, resultado_operacional numeric, resultado_operacional_pct numeric,
  impostos numeric, impostos_pct numeric, lucro_liquido numeric, lucro_liquido_pct numeric,
  fechado boolean, fechado_em timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mes date := make_date(p_ano, p_mes, 1);
  l record; s jsonb; f timestamptz;
  bruta numeric := 0; canc numeric := 0; npag numeric := 0; liq numeric := 0; c_mv numeric := 0;
  tx numeric := 0; ad numeric := 0; fx numeric := 0; va numeric := 0; dv numeric := 0; imp numeric := 0;
  er numeric := 0; ec numeric := 0; et numeric := 0;
  r_rec numeric; r_cmv numeric; r_tx numeric;
  aliq numeric; todos_fechados boolean := true; ult_fech timestamptz;
  res numeric;
BEGIN
  IF NOT public.eh_owner() THEN RAISE EXCEPTION 'acesso negado'; END IF;
  SELECT coalesce(max(c.aliquota_imposto),0)/100.0 INTO aliq FROM public.config c;

  FOR l IN SELECT id FROM public.lojas WHERE p_loja_id IS NULL OR id = p_loja_id LOOP
    SELECT df.linhas, df.fechado_em INTO s, f FROM public.dre_fechamentos df WHERE df.loja_id = l.id AND df.mes = v_mes;
    IF s IS NULL THEN
      todos_fechados := false;
      SELECT to_jsonb(v) INTO s FROM public.dre_mensal_vivo(p_ano, p_mes, l.id) v;
      -- estornos do mês de pedidos que pertencem a meses já fechados
      WITH ev AS (
        SELECT DISTINCT e.order_sn FROM public.pedidos_status_eventos e
        JOIN public.pedidos p ON p.loja_id = e.loja_id AND p.order_sn = e.order_sn
        WHERE e.loja_id = l.id
          AND (e.ocorrido_em AT TIME ZONE 'America/Sao_Paulo')::date >= v_mes
          AND (e.ocorrido_em AT TIME ZONE 'America/Sao_Paulo')::date < (v_mes + interval '1 month')::date
          AND e.status_para IN ('CANCELLED','TO_RETURN')
          AND coalesce(e.status_de,'') NOT IN ('UNPAID','CANCELLED','TO_RETURN')
          AND p.status IN ('CANCELLED','TO_RETURN')
          AND EXISTS (SELECT 1 FROM public.dre_fechamentos d2 WHERE d2.loja_id = l.id
                AND d2.mes = date_trunc('month', p.data_criacao_pedido AT TIME ZONE 'America/Sao_Paulo')::date
                AND d2.mes < v_mes)
      )
      SELECT
        coalesce(sum(coalesce((SELECT sum(pi.receita) FROM public.pedido_itens pi WHERE pi.loja_id = l.id AND pi.order_sn = p.order_sn), p.valor_total)),0),
        coalesce(sum((SELECT coalesce(sum(pic.custo_total),0) FROM public.pedido_itens_custeado pic WHERE pic.loja_id = l.id AND pic.order_sn = p.order_sn)),0),
        coalesce(sum(coalesce(p.comissao,0)+coalesce(p.taxa_servico,0)+coalesce(p.taxa_transacao,0)),0)
      INTO r_rec, r_cmv, r_tx
      FROM ev JOIN public.pedidos p ON p.loja_id = l.id AND p.order_sn = ev.order_sn;
      er := er + r_rec; ec := ec + r_cmv; et := et + r_tx;
      imp := imp - r_rec * aliq;
    ELSE
      IF ult_fech IS NULL OR f > ult_fech THEN ult_fech := f; END IF;
    END IF;
    bruta := bruta + coalesce((s->>'receita_bruta')::numeric,0);
    canc := canc + coalesce((s->>'cancelamentos')::numeric,0);
    npag := npag + coalesce((s->>'nao_pagos')::numeric,0);
    liq := liq + coalesce((s->>'receita_liquida')::numeric,0);
    c_mv := c_mv + coalesce((s->>'cmv')::numeric,0);
    tx := tx + coalesce((s->>'taxas_marketplace')::numeric,0);
    ad := ad + coalesce((s->>'ads')::numeric,0);
    fx := fx + coalesce((s->>'despesas_fixas')::numeric,0);
    va := va + coalesce((s->>'despesas_variaveis')::numeric,0);
    dv := dv + coalesce((s->>'devolucoes')::numeric,0);
    imp := imp + coalesce((s->>'impostos')::numeric,0);
    s := NULL; f := NULL;
  END LOOP;

  liq := liq - er; c_mv := c_mv - ec; tx := tx - et;
  res := liq - c_mv - tx - ad - fx - va - dv;

  receita_bruta := round(bruta,2); cancelamentos := round(canc,2); nao_pagos := round(npag,2);
  estornos_receita := round(er,2); receita_liquida := round(liq,2);
  cmv := round(c_mv,2); estornos_cmv := round(ec,2); lucro_bruto := round(liq-c_mv,2);
  taxas_marketplace := round(tx,2); estornos_taxas := round(et,2);
  ads := round(ad,2); despesas_fixas := round(fx,2); despesas_variaveis := round(va,2); devolucoes := round(dv,2);
  resultado_operacional := round(res,2); impostos := round(imp,2); lucro_liquido := round(res-imp,2);
  cmv_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*c_mv/liq,1) END;
  lucro_bruto_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*(liq-c_mv)/liq,1) END;
  taxas_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*tx/liq,1) END;
  ads_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*ad/liq,1) END;
  despesas_fixas_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*fx/liq,1) END;
  despesas_variaveis_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*va/liq,1) END;
  devolucoes_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*dv/liq,1) END;
  resultado_operacional_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*res/liq,1) END;
  impostos_pct := round(aliq*100,1);
  lucro_liquido_pct := CASE WHEN liq=0 THEN 0 ELSE round(100*(res-imp)/liq,1) END;
  fechado := todos_fechados; fechado_em := CASE WHEN todos_fechados THEN ult_fech END;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION public.dre_mensal_contabil(integer,integer,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dre_mensal_contabil(integer,integer,bigint) TO authenticated;