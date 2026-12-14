DROP FUNCTION IF EXISTS public.registrar_custo(bigint, bigint, numeric, date, text);

CREATE FUNCTION public.registrar_custo(p_item_id bigint, p_model_id bigint, p_custo numeric, p_inicio date DEFAULT NULL::date, p_observacao text DEFAULT NULL::text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_inicio date := coalesce(p_inicio, (now() at time zone 'America/Sao_Paulo')::date);
  v_loja bigint := p_loja_id;
begin
  if not public.has_role(auth.uid(), 'admin'::public.app_role) or not public.eh_owner() then
    raise exception 'acesso negado';
  end if;
  if p_custo is null or p_custo < 0 then
    raise exception 'custo inválido';
  end if;

  if v_loja is null then
    select pr.loja_id into v_loja from public.produtos pr
     where pr.item_id = p_item_id and pr.model_id = p_model_id
     order by pr.atualizado_em desc limit 1;
  end if;
  if v_loja is null then
    select pr.loja_id into v_loja from public.produtos pr
     where pr.item_id = p_item_id order by pr.atualizado_em desc limit 1;
  end if;
  if v_loja is null then
    select min(id) into v_loja from public.lojas where status = 'ativa';
  end if;
  if v_loja is null then
    raise exception 'loja do produto não encontrada';
  end if;

  update public.produto_custos
     set vigencia_fim = v_inicio - 1
   where loja_id = v_loja and item_id = p_item_id and model_id = p_model_id
     and vigencia_fim is null and vigencia_inicio < v_inicio;

  delete from public.produto_custos
   where loja_id = v_loja and item_id = p_item_id and model_id = p_model_id
     and vigencia_inicio = v_inicio;

  insert into public.produto_custos (loja_id, item_id, model_id, custo_unitario, vigencia_inicio, observacao)
  values (v_loja, p_item_id, p_model_id, p_custo, v_inicio, p_observacao);
end;
$function$;

REVOKE ALL ON FUNCTION public.registrar_custo(bigint, bigint, numeric, date, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_custo(bigint, bigint, numeric, date, text, bigint) TO authenticated, service_role;