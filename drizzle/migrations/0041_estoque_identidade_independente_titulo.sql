ALTER TABLE public.estoque_itens ADD COLUMN sku_referencia text;
COMMENT ON COLUMN public.estoque_itens.sku_referencia IS 'Referência de SKU preservada para itens manuais; alterações de título não modificam esta coluna. Vínculos automáticos usam estoque_item_id, marketplace, item_id e model_id.';
UPDATE public.estoque_itens SET sku_referencia = COALESCE(substring(descricao from '(?i)^\s*SKU\s+(.+?)\s*$'), nome);
CREATE OR REPLACE FUNCTION public.estoque_listar_v3()
RETURNS TABLE(id uuid,nome text,descricao text,imagem_url text,unidade text,saldo numeric,estoque_minimo numeric,unidades_por_caixa numeric,ativo boolean,vinculos jsonb,vendidos_30d numeric,sku_referencia text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
SELECT e.id,e.nome,e.descricao,e.imagem_url,e.unidade,e.saldo,e.estoque_minimo,e.unidades_por_caixa,e.ativo,
COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'marketplace',v.marketplace,'item_id',v.item_id,'model_id',v.model_id,'fator',v.fator,'ativo',v.ativo,'produto',p.produto,'variacao',p.variacao,'sku',p.sku,'imagem_url',p.imagem_url) ORDER BY p.produto NULLS LAST,p.variacao NULLS LAST)
FROM public.estoque_vinculos v LEFT JOIN public.produtos p ON p.item_id=v.item_id AND p.model_id=v.model_id AND p.marketplace=v.marketplace WHERE v.estoque_item_id=e.id),'[]'::jsonb),
COALESCE((SELECT -SUM(m.quantidade) FROM public.estoque_movimentos m WHERE m.estoque_item_id=e.id AND m.origem='venda' AND m.created_at>=now()-interval '30 days'),0),e.sku_referencia
FROM public.estoque_itens e WHERE public.has_role(auth.uid(),'admin'::public.app_role) AND public.eh_owner()
ORDER BY e.saldo ASC,e.id;
$function$;
REVOKE ALL ON FUNCTION public.estoque_listar_v3() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.estoque_listar_v3() TO authenticated,service_role;