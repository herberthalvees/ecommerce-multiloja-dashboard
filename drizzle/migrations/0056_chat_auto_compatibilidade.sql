ALTER TABLE public.config ADD COLUMN IF NOT EXISTS chat_auto_compat_ativo boolean NOT NULL DEFAULT true;

CREATE TABLE public.chat_auto_compat (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  loja_id integer NOT NULL,
  item_id bigint NOT NULL,
  produto text,
  moto text NOT NULL,
  moto_chave text GENERATED ALWAYS AS (lower(regexp_replace(trim(moto), '\s+', ' ', 'g'))) STORED,
  serve boolean NOT NULL,
  observacao text,
  fonte text NOT NULL DEFAULT 'manual',
  conversation_id text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (loja_id, item_id, moto_chave)
);
CREATE INDEX chat_auto_compat_item ON public.chat_auto_compat (loja_id, item_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_auto_compat TO authenticated;
GRANT ALL ON public.chat_auto_compat TO service_role;
ALTER TABLE public.chat_auto_compat ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner read chat_auto_compat" ON public.chat_auto_compat FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE POLICY "owner insert chat_auto_compat" ON public.chat_auto_compat FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE POLICY "owner update chat_auto_compat" ON public.chat_auto_compat FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner()) WITH CHECK (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE POLICY "owner delete chat_auto_compat" ON public.chat_auto_compat FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE TRIGGER chat_auto_compat_updated_at BEFORE UPDATE ON public.chat_auto_compat FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();