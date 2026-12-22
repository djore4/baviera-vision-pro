-- Demos: anúncios de caetano.pt (migração 20261228100000).
\set ON_ERROR_STOP on
delete from t.results;

insert into public.app_roles (name, is_admin, permissions) values
  ('An Vendedor', false, '{"demos": "view"}'),
  ('An Sem Demos', false, '{"demos": "none"}')
  on conflict (name) do update set permissions = excluded.permissions;
insert into public.app_users (nome, email, perfil, local) values
  ('An Feira', 'an_feira@x.pt', 'An Vendedor', '["Feira"]'),
  ('An Sem',   'an_sem@x.pt',   'An Sem Demos', '["Feira"]')
  on conflict (email) do update set perfil = excluded.perfil, local = excluded.local;
insert into public.viaturas (chassis, matricula, modelo, local, marca, estado_negocio) values
  ('AN-AVR', 'AN-00-01', 'X1', '["Aveiro"]', 'BMW', 'VD'),
  ('AN-FEI', 'AN-00-02', 'X3', '["Feira"]',  'BMW', 'VD');
insert into public.demos_anuncios (chassis, url) values
  ('AN-AVR', 'https://caetano.pt/a/'), ('AN-FEI', 'https://caetano.pt/b/');

begin;
select t.as_user('an_feira@x.pt');
select t.check('anúncios: vê só os das viaturas que vê no tab Demos',
  (select array_agg(chassis) from public.demos_anuncios) = array['AN-FEI']);
select t.check('anúncios: ninguém escreve pela aplicação',
  t.dml($q$ update public.demos_anuncios set url = 'x' $q$) <= 0
  and t.dml($q$ delete from public.demos_anuncios $q$) <= 0
  and t.dml($q$ insert into public.demos_anuncios (chassis) values ('X') $q$) <= 0);
select t.back();
commit;

begin;
select t.as_user('an_sem@x.pt');
select t.check('anúncios: sem o tab Demos não vê nenhum', (select count(*) from public.demos_anuncios) = 0);
select t.back();
commit;

select t.check('segredo e agendamento: fora do alcance dos utilizadores',
  not has_function_privilege('authenticated', 'public.sync_anuncios_cron_ok(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_anuncios_agendar(text)', 'execute')
  and not has_function_privilege('anon', 'public.sync_anuncios_agendar(text)', 'execute'));

delete from public.demos_anuncios where chassis like 'AN-%';
delete from public.viaturas where chassis like 'AN-%';

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'demos-anuncios: % falhas', f;
  if f > 0 then raise exception 'demos-anuncios falhou'; end if; end $$;
