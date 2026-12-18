ALTER TABLE public.config ADD COLUMN IF NOT EXISTS precificacao_imposto_pct numeric NOT NULL DEFAULT 4.2;
UPDATE public.config SET precificacao_imposto_pct = aliquota_imposto WHERE id = 1 AND aliquota_imposto IS NOT NULL;
COMMENT ON COLUMN public.config.precificacao_imposto_pct IS 'Imposto (%) usado só na simulação da aba Precificação; não afeta DRE nem Dashboard.';