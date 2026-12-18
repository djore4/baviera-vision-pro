-- Demos: preço pendente de publicação no site (migração 20261221100000).
\set ON_ERROR_STOP on
delete from t.results;

create or replace function t.sqlstate_of(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on function t.sqlstate_of(text) to anon, authenticated;

insert into public.app_roles (name, is_admin, permissions) values
  ('Pub Precos',   false, '{"demos": "view", "demos:precos": "edit"}'),
  ('Pub Vendedor', false, '{"demos": "view"}')
  on conflict (name) do update set permissions = excluded.permissions;
insert into public.app_users (nome, email, perfil, local) values
  ('Pub Aveiro', 'pub_aveiro@x.pt', 'Pub Precos',   '["Aveiro"]'),
  ('Pub Feira',  'pub_feira@x.pt',  'Pub Precos',   '["Feira"]'),
  ('Pub Vend',   'pub_vend@x.pt',   'Pub Vendedor', '["Feira"]')
  on conflict (email) do update set perfil = excluded.perfil, local = excluded.local;

delete from public.notification_reads; delete from public.notifications;
delete from public.viaturas where chassis like 'PS%';
delete from public.demos_publicacao_site where chassis like 'PS%';

-- Viaturas novas: com preço → pendentes (ainda não estão no site); VU, Motorrad e sem preço ficam fora.
insert into public.viaturas (chassis, matricula, modelo, local, marca, estado_negocio, inputs) values
  ('PS-AVR', 'PS-00-01', 'X1', '["Aveiro"]', 'BMW', 'VD', '{"pvp_desc": 40000, "pvb": 35000}'),
  ('PS-FEI', 'PS-00-02', 'X3', '["Feira"]',  'BMW', 'VD', '{"pvp_desc": 55000}'),
  ('PS-TXT', 'PS-00-03', 'i4', '["Aveiro"]', 'BMW', null, '"{\"pvp_desc\": 48000}"'),
  ('PS-VU',  'PS-00-04', 'X5', '["Aveiro"]', 'BMW', 'VU', '{"pvp_desc": 30000}'),
  ('PS-MOT', 'PS-00-05', 'R 1300', '["Aveiro"]', '["BMW Motorrad"]', 'VD', '{"pvp_desc": 20000}'),
  ('PS-SEM', 'PS-00-06', 'iX', '["Aveiro"]', 'BMW', 'VD', '{"pvb": 70000}');

select t.check('viatura nova com preço fica pendente; VU, Motorrad e sem preço ficam fora; inputs em texto JSON contam',
  (select array_agg(chassis order by chassis) from public.demos_publicacao_site where chassis like 'PS%' and pendente)
    = array['PS-AVR', 'PS-FEI', 'PS-TXT']
  and (select preco from public.demos_publicacao_site where chassis = 'PS-TXT') = 48000
  and (select alterado_por from public.demos_publicacao_site where chassis = 'PS-AVR') = 'Sincronização');

-- Situação inicial simulada: PS-AVR e PS-FEI publicados.
update public.demos_publicacao_site set preco_site = preco where chassis in ('PS-AVR', 'PS-FEI');

-- Mudar outro campo (ou gravar o mesmo preço) não gera pendência.
update public.viaturas set inputs = inputs || '{"pvb": 36000}' where chassis = 'PS-AVR';
select t.check('gravar sem mudar o PVP Final não gera pendência',
  not (select pendente from public.demos_publicacao_site where chassis = 'PS-AVR'));

-- Mudar o preço pela janela de preços (quem gere os preços do local).
begin;
select t.as_user('pub_aveiro@x.pt');
select t.check('resp. Aveiro: grava o preço da sua viatura',
  t.sqlstate_of($q$ select public.demos_gravar_precos('PS-AVR', '{"pvp_desc": 39000}') $q$) = 'ok');
select t.back();
commit;
select t.check('preço mudou: fica pendente, com o preço do site, o novo e quem mudou',
  (select pendente and preco = 39000 and preco_site = 40000 and alterado_por = 'pub_aveiro@x.pt'
   from public.demos_publicacao_site where chassis = 'PS-AVR'));

-- Voltar ao preço já publicado limpa a pendência sozinho.
update public.viaturas set inputs = inputs || '{"pvp_desc": 40000}' where chassis = 'PS-AVR';
select t.check('voltar ao preço publicado limpa a pendência',
  not (select pendente from public.demos_publicacao_site where chassis = 'PS-AVR'));
update public.viaturas set inputs = inputs || '{"pvp_desc": 38500}' where chassis = 'PS-AVR';

-- Leitura e confirmação.
begin;
select t.as_user('pub_vend@x.pt');
select t.check('vendedor de Feira (local restrito): vê o registo das viaturas que vê, não as de Aveiro',
  (select array_agg(chassis) from public.demos_publicacao_site where chassis like 'PS%') = array['PS-FEI']);
select t.check('vendedor: não confirma nem escreve na tabela',
  t.sqlstate_of($q$ select public.demos_confirmar_publicacao('PS-AVR') $q$) = '42501'
  and t.dml($q$ update public.demos_publicacao_site set preco_site = preco $q$) <= 0);
select t.back();
commit;

begin;
select t.as_user('pub_feira@x.pt');
select t.check('resp. Feira: não confirma viaturas de outro local',
  t.sqlstate_of($q$ select public.demos_confirmar_publicacao('PS-AVR') $q$) = '42501');
select t.back();
commit;

-- Aviso de 24 h (corre como o agendador).
update public.demos_publicacao_site set alterado_em = now() - interval '25 hours' where chassis in ('PS-AVR', 'PS-TXT');
create temp table r as select public.demos_avisos_publicacao() as n;
select t.check('aviso: só pendências com mais de 24 h, para @admin, com link e preços',
  (select n from r) = 2
  and (select count(*) from public.notifications where audience = '@admin' and title = 'Demos · preço por publicar no site') = 2
  and (select body from public.notifications where link = '/demos?chassis=PS-AVR')
      like 'X1 — PS-00-01 · preço mudou de 40.000 € para 38.500 € há 25 h%'
  and (select body from public.notifications where link = '/demos?chassis=PS-TXT') like 'i4 — PS-00-03 · preço 48.000 € há 25 h%');
update r set n = public.demos_avisos_publicacao();
select t.check('aviso: não repete a mesma pendência', (select n from r) = 0);
select t.check('aviso: a função não é dos utilizadores',
  not has_function_privilege('authenticated', 'public.demos_avisos_publicacao(timestamptz)', 'execute'));

begin;
select t.as_user('pub_aveiro@x.pt');
select t.check('resp. Aveiro: confirma a publicação da sua viatura',
  t.sqlstate_of($q$ select public.demos_confirmar_publicacao('PS-AVR') $q$) = 'ok');
select t.back();
commit;
select t.check('confirmado: deixa de estar pendente, regista quem e o preço publicado',
  (select not pendente and preco_site = 38500 and confirmado_por = 'pub_aveiro@x.pt' and confirmado_em is not null
   from public.demos_publicacao_site where chassis = 'PS-AVR'));

-- Nova mudança depois de confirmar: nova pendência, novo aviso possível.
update public.viaturas set inputs = inputs || '{"pvp_desc": 37900}' where chassis = 'PS-AVR';
update public.demos_publicacao_site set alterado_em = now() - interval '30 hours' where chassis = 'PS-AVR';
update r set n = public.demos_avisos_publicacao();
select t.check('nova mudança: nova pendência e novo aviso',
  (select n from r) = 1
  and (select pendente and aviso_id is not null from public.demos_publicacao_site where chassis = 'PS-AVR'));

delete from public.viaturas where chassis like 'PS%';
delete from public.demos_publicacao_site where chassis like 'PS%';
delete from public.notification_reads; delete from public.notifications;
drop table r;

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'demos-publicacao: % falhas', f;
  if f > 0 then raise exception 'demos-publicacao falhou'; end if; end $$;
