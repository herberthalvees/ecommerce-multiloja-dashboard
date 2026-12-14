CREATE OR REPLACE FUNCTION public.taxa_pedido_efetiva(p_data timestamp with time zone, p_receita numeric, p_comissao numeric, p_taxa_servico numeric, p_taxa_transacao numeric)
 RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  SELECT coalesce(p_comissao, 0) + coalesce(p_taxa_servico, 0) + coalesce(p_taxa_transacao, 0)
$function$;