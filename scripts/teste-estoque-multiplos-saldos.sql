-- Run with psql -v ON_ERROR_STOP=1 -f scripts/teste-estoque-multiplos-saldos.sql.
-- All fixtures and movements are rolled back, including on assertion failure.
BEGIN;
DO $$
DECLARE
  bege uuid;
  preto uuid;
  loja bigint;
  outra_loja bigint;
  pedido text := 'TEST-STOCK-' || gen_random_uuid()::text;
  kit jsonb := '[{"item_id":-870001,"model_id":1,"model_quantity_purchased":2}]';
  individual jsonb := '[{"item_id":-870001,"model_id":2,"model_quantity_purchased":3}]';
BEGIN
  SELECT id INTO loja FROM public.lojas WHERE id <> 999 ORDER BY id LIMIT 1;
  SELECT id INTO outra_loja FROM public.lojas WHERE id <> 999 AND id <> loja ORDER BY id LIMIT 1;
  IF loja IS NULL OR outra_loja IS NULL THEN RAISE EXCEPTION 'Tests require two real stores'; END IF;
  INSERT INTO public.estoque_itens (nome, saldo, unidade, unidades_por_caixa)
    VALUES ('TEST-G-BEGE',100,'un',100) RETURNING id INTO bege;
  INSERT INTO public.estoque_itens (nome, saldo, unidade, unidades_por_caixa)
    VALUES ('TEST-G-PRETO',80,'un',100) RETURNING id INTO preto;
  INSERT INTO public.estoque_vinculos (estoque_item_id,marketplace,item_id,model_id,fator)
    VALUES (bege,'shopee',-870001,1,1),(preto,'shopee',-870001,1,1),
           (bege,'shopee',-870001,2,1),(bege,'shopee',-870001,3,2),(preto,'shopee',-870001,3,1);

  -- Only duplicates INSIDE the same item are rejected.
  BEGIN
    INSERT INTO public.estoque_vinculos (estoque_item_id,marketplace,item_id,model_id,fator)
      VALUES (bege,'shopee',-870001,1,2);
    RAISE EXCEPTION 'Duplicate inside one stock item was allowed';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- Individual: 3 units reduce only G Bege.
  INSERT INTO public.pedidos (loja_id,order_sn,status,itens,data_criacao_pedido)
    VALUES (loja,pedido || '-individual','READY_TO_SHIP',individual,now() + interval '1 minute');
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 97 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 80 THEN RAISE EXCEPTION 'Individual stock debit failed'; END IF;

  -- Two kits G Bege + G Preto: debit 2 units from EACH independent item.
  INSERT INTO public.pedidos (loja_id,order_sn,status,itens,data_criacao_pedido)
    VALUES (loja,pedido,'READY_TO_SHIP',kit,now() + interval '1 minute');
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 95 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 78 THEN RAISE EXCEPTION 'Two-component kit debit failed'; END IF;
  -- Reimport and repeated status changes must not debit twice.
  UPDATE public.pedidos SET itens=kit, status='SHIPPED' WHERE order_sn=pedido AND loja_id=loja;
  UPDATE public.pedidos SET itens=kit WHERE order_sn=pedido AND loja_id=loja;
  IF (SELECT count(*) FROM public.estoque_movimentos WHERE order_sn=pedido AND origem='venda') <> 2 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 95 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 78 THEN RAISE EXCEPTION 'Repeated synchronization duplicated kit debits'; END IF;

  -- Same order number in another store is a separate sale.
  INSERT INTO public.pedidos (loja_id,order_sn,status,itens,data_criacao_pedido)
    VALUES (outra_loja,pedido,'READY_TO_SHIP',kit,now() + interval '1 minute');
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 93 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 76 THEN RAISE EXCEPTION 'Stores incorrectly deduplicated'; END IF;

  -- Refund uses recorded quantities, even after changing a component factor.
  UPDATE public.estoque_vinculos SET fator=7 WHERE estoque_item_id=bege AND item_id=-870001 AND model_id=1;
  UPDATE public.pedidos SET status='CANCELLED' WHERE order_sn=pedido AND loja_id=loja;
  UPDATE public.pedidos SET status='CANCELLED' WHERE order_sn=pedido AND loja_id=loja;
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 95 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 78 OR
     (SELECT count(*) FROM public.estoque_movimentos WHERE order_sn=pedido AND origem='cancelamento') <> 2 THEN RAISE EXCEPTION 'Refund repeated or leaked across stores'; END IF;
  UPDATE public.pedidos SET status='TO_RETURN' WHERE order_sn=pedido AND loja_id=outra_loja;
  UPDATE public.pedidos SET status='CANCELLED' WHERE order_sn=pedido AND loja_id=outra_loja;
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 97 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 80 THEN RAISE EXCEPTION 'Other-store refund failed'; END IF;

  -- Each component retains its own factor: 3 kits × (2 Bege + 1 Preto).
  INSERT INTO public.pedidos (loja_id,order_sn,status,itens,data_criacao_pedido)
    VALUES (loja,pedido || '-fatores','READY_TO_SHIP','[{"item_id":-870001,"model_id":3,"model_quantity_purchased":3}]',now() + interval '1 minute');
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 91 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 77 THEN RAISE EXCEPTION 'Independent factors failed'; END IF;
  -- No retroactive debit, unpaid debit, or demo debit.
  INSERT INTO public.pedidos (loja_id,order_sn,status,itens,data_criacao_pedido)
    VALUES (loja,pedido || '-old','READY_TO_SHIP',kit,now() - interval '1 day'),
           (loja,pedido || '-unpaid','UNPAID',kit,now() + interval '1 minute');
  IF EXISTS (SELECT 1 FROM public.lojas WHERE id=999) THEN
    INSERT INTO public.pedidos (loja_id,order_sn,status,itens,data_criacao_pedido)
      VALUES (999,pedido || '-demo','READY_TO_SHIP',kit,now() + interval '1 minute');
  END IF;
  IF (SELECT saldo FROM public.estoque_itens WHERE id=bege) <> 91 OR
     (SELECT saldo FROM public.estoque_itens WHERE id=preto) <> 77 THEN RAISE EXCEPTION 'Historical/unpaid/demo sale changed stock'; END IF;
  RAISE NOTICE 'PASS: individual, kit, independent factors, duplicate links, reimport, refunds, store isolation, historical/unpaid/demo guards';
END; $$;
ROLLBACK;