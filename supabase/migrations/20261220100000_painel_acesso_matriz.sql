-- Diário (chave 'painel'): acesso inicial no modelo de permissões em matriz.
-- A migração painel_acesso_inicial lia as colunas antigas (permissions / permissions_local), que as
-- funções em modelo_matriz já não usam, e não tinha efeito. Aqui aplica-se a mesma regra à matriz
-- (local → equipa → tab): 'view' do Diário em cada célula onde a função já vê o WIP ('retails') ou a
-- Carteira ('carteira'), e só onde a chave ainda não existe. Não retira nada; depois gere-se em
-- Utilizadores → Funções. Reexecutar é inofensivo.

do $$
declare
  r record;
  m jsonb;
  l text;
  e text;
  cel jsonb;
begin
  for r in select name, permissions_matriz from public.app_roles where not is_admin and permissions_matriz is not null loop
    m := r.permissions_matriz;
    for l in select jsonb_object_keys(m) loop
      continue when jsonb_typeof(m -> l) <> 'object';
      for e in select jsonb_object_keys(m -> l) loop
        cel := m -> l -> e;
        if jsonb_typeof(cel) = 'object' and not (cel ? 'painel')
           and (coalesce(cel ->> 'retails', 'none') in ('view', 'edit') or coalesce(cel ->> 'carteira', 'none') in ('view', 'edit')) then
          m := jsonb_set(m, array[l, e, 'painel'], '"view"'::jsonb);
        end if;
      end loop;
    end loop;
    if m is distinct from r.permissions_matriz then
      update public.app_roles set permissions_matriz = m where name = r.name;
    end if;
  end loop;
end
$$;
