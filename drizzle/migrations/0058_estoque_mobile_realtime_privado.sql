CREATE OR REPLACE FUNCTION public.estoque_notificar_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid;
BEGIN
  IF current_setting('app.sync', true) = 'on' THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM new_rows) THEN RETURN NULL; END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM old_rows) THEN RETURN NULL; END IF;
  ELSE
    IF NOT EXISTS (SELECT * FROM new_rows EXCEPT SELECT * FROM old_rows) THEN RETURN NULL; END IF;
  END IF;
  FOR v_user IN
    SELECT DISTINCT p.user_id FROM public.usuarios_papeis p
    JOIN public.user_roles r ON r.user_id = p.user_id AND r.role = 'admin'::public.app_role
    WHERE p.papel = 'owner'
  LOOP
    PERFORM realtime.send('{}'::jsonb, 'estoque-alterado', 'estoque-owner:' || v_user::text, true);
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.estoque_notificar_owner() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.estoque_notificar_owner() TO service_role;
CREATE POLICY "owner inventory doorbell" ON realtime.messages FOR SELECT TO authenticated
USING ((SELECT realtime.topic()) = 'estoque-owner:' || (SELECT auth.uid())::text
  AND (SELECT public.eh_owner()) AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['estoque_itens', 'estoque_vinculos', 'estoque_movimentos', 'estoque_historico_limpezas'] LOOP
    EXECUTE format('CREATE TRIGGER estoque_mobile_insert AFTER INSERT ON public.%I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.estoque_notificar_owner()', t);
    EXECUTE format('CREATE TRIGGER estoque_mobile_update AFTER UPDATE ON public.%I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.estoque_notificar_owner()', t);
    EXECUTE format('CREATE TRIGGER estoque_mobile_delete AFTER DELETE ON public.%I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.estoque_notificar_owner()', t);
  END LOOP;
END;
$$;