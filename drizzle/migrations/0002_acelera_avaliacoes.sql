DROP POLICY IF EXISTS "owner read avaliacoes" ON public.avaliacoes;
DROP POLICY IF EXISTS "admins update avaliacoes" ON public.avaliacoes;
DROP POLICY IF EXISTS "admins delete avaliacoes" ON public.avaliacoes;
CREATE POLICY "owner read avaliacoes" ON public.avaliacoes FOR SELECT TO authenticated
  USING ((select public.has_role(auth.uid(), 'admin'::app_role)) AND (select public.eh_owner()));
CREATE POLICY "admins update avaliacoes" ON public.avaliacoes FOR UPDATE TO authenticated
  USING ((select public.has_role(auth.uid(), 'admin'::app_role)) AND (select public.eh_owner()));
CREATE POLICY "admins delete avaliacoes" ON public.avaliacoes FOR DELETE TO authenticated
  USING ((select public.has_role(auth.uid(), 'admin'::app_role)) AND (select public.eh_owner()));
CREATE INDEX IF NOT EXISTS avaliacoes_loja_criado_idx ON public.avaliacoes (loja_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS avaliacoes_respondida_enviada_idx ON public.avaliacoes (respondida, enviada_em DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS avaliacoes_loja_respondida_enviada_idx ON public.avaliacoes (loja_id, respondida, enviada_em DESC NULLS LAST);