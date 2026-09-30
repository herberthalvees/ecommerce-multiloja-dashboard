
do $$
declare r record; def text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname='public' and p.prokind='f'
      and (p.prosrc ~* 'p_loja_id is null and (\w+\.)?loja_id <> 999\)' or p.prosrc ~* 'p_loja_id IS NULL AND id <> 999\)')
  loop
    def := pg_get_functiondef(r.oid);
    def := regexp_replace(def, '(p_loja_id is null and ((\w+\.)?)loja_id <> 999)\)', 'p_loja_id is null and (\2loja_id <> 999 or (select public.eh_demo())))', 'gi');
    def := regexp_replace(def, 'p_loja_id IS NULL AND id <> 999\)', 'p_loja_id IS NULL AND (id <> 999 OR public.eh_demo()))', 'gi');
    execute def;
  end loop;
end $$;
