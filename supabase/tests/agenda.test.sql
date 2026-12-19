-- Agenda de demos (migração 20261205100000_agenda_demos): acesso pela matriz, validações e sobreposições.
\set ON_ERROR_STOP on
delete from t.results;

create or replace function t.sqlstate_of(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok'; exception when others then return sqlstate; end $$;
grant execute on function t.sqlstate_of(text) to anon, authenticated;

delete from public.app_users where email like 'ag\_%@x.pt';
insert into public.app_roles (name, is_admin, permissions_matriz) values
  ('Agenda Edit', false, '{"Aveiro":{"_":{"agenda":"edit"}}}'),
  ('Agenda View', false, '{"Aveiro":{"_":{"agenda":"view"}}}'),
  ('Agenda Nada', false, '{"Aveiro":{"_":{"retails":"edit"}}}')
  on conflict (name) do update set permissions_matriz = excluded.permissions_matriz;
insert into public.app_users (nome, email, perfil, local) values
  ('Ag Edit', 'ag_edit@x.pt', 'Agenda Edit', '["Aveiro"]'),
  ('Ag View', 'ag_view@x.pt', 'Agenda View', '["Aveiro"]'),
  ('Ag Nada', 'ag_nada@x.pt', 'Agenda Nada', '["Aveiro"]');

delete from public.agenda_demos where chassis like 'AG-%';
delete from public.viaturas where chassis like 'AG-%';
insert into public.viaturas (chassis, matricula, modelo, versao, local, marca, estado_negocio) values
  ('AG-AV1', 'AA-11-AA', 'X1', 'sDrive18d', '["Aveiro"]', '["BMW"]', 'VD'),
  ('AG-AV2', 'BB-22-BB', 'i4', 'eDrive35', '["Aveiro"]', 'BMW', null),
  ('AG-VU',  'CC-33-CC', 'X3', 'xDrive20d', '["Aveiro"]', 'BMW', 'VU'),
  ('AG-MOT', 'DD-44-DD', 'R 1300 GS', null, '["Aveiro"]', '["BMW Motorrad"]', 'VD'),
  ('AG-PO',  'EE-55-EE', 'X5', 'xDrive50e', '["Porto"]', 'BMW', 'VD');

-- Viaturas
begin; select t.as_user('ag_view@x.pt');
select t.check('viaturas: só demos de Aveiro (sem VU, sem Motorrad, sem outros locais)',
  (select array_agg(chassis order by chassis) from public.agenda_viaturas() where chassis like 'AG-%') = array['AG-AV1', 'AG-AV2']);
select t.back(); commit;
begin; select t.as_user('ag_nada@x.pt');
select t.check('viaturas: sem acesso à agenda não lista', t.sqlstate_of($q$ select * from public.agenda_viaturas() $q$) = '42501');
select t.back(); commit;

-- Escrita
begin; select t.as_user('ag_edit@x.pt');
select t.check('edit: cria reserva interna (sem cliente, mesmo que venha preenchido)',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, tipo, responsavel_nome, responsavel_email, cliente_nome)
     values ('AG-AV1', '2027-01-04 09:00+00', '2027-01-04 12:00+00', 'interno', ' Ag Edit ', 'AG_EDIT@x.pt', 'Ignorado') $q$) = 'ok');
select t.check('edit: cria empréstimo a cliente',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, tipo, responsavel_nome, cliente_nome)
     values ('AG-AV1', '2027-01-04 12:00+00', '2027-01-06 10:00+00', 'cliente', 'Ag Edit', 'Maria Silva') $q$) = 'ok');
select t.check('edit: recusa sobreposição na mesma viatura (23P01)',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV1', '2027-01-05 08:00+00', '2027-01-05 09:00+00', 'X') $q$) = '23P01');
select t.check('edit: outra viatura no mesmo período pode',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-01-05 08:00+00', '2027-01-05 09:00+00', 'X') $q$) = 'ok');
select t.check('edit: valida cliente, responsável, período, duração e viatura',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, tipo, responsavel_nome)
     values ('AG-AV2', '2027-02-01 09:00+00', '2027-02-01 10:00+00', 'cliente', 'X') $q$) = '22023'
  and t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-02-01 09:00+00', '2027-02-01 10:00+00', '  ') $q$) = '22023'
  and t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-02-01 10:00+00', '2027-02-01 09:00+00', 'X') $q$) in ('22023', '23514')
  and t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-02-01 09:00+00', '2027-06-01 09:00+00', 'X') $q$) = '22023'
  and t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-NAO', '2027-02-01 09:00+00', '2027-02-01 10:00+00', 'X') $q$) = 'P0002');
select t.check('edit: alterar a própria reserva sem conflito com ela mesma',
  t.dml($q$ update public.agenda_demos set fim = '2027-01-04 11:30+00' where chassis = 'AG-AV1' and tipo = 'interno' $q$) = 1);
select t.check('edit: apaga', t.dml($q$ delete from public.agenda_demos where chassis = 'AG-AV2' $q$) = 1);
select t.back(); commit;

select t.check('gravado normalizado, com autor e no histórico',
  (select responsavel_nome = 'Ag Edit' and responsavel_email = 'ag_edit@x.pt' and cliente_nome is null and created_by = 'ag_edit@x.pt'
     from public.agenda_demos where chassis = 'AG-AV1' and tipo = 'interno')
  and exists (select 1 from public.historico where tabela = 'agenda_demos' and acao = 'DELETE'));


-- Troca entre colegas (agenda_passar)
begin; select t.as_user('ag_edit@x.pt');
insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome, responsavel_email)
  values ('AG-AV2', '2027-04-01 09:00+00', '2027-04-05 18:00+00', 'Ag Edit', 'ag_edit@x.pt');
select t.check('troca: fecha a atual e abre a do colega até ao fim original',
  t.sqlstate_of($q$ select public.agenda_passar((select id from public.agenda_demos where chassis = 'AG-AV2' and inicio = '2027-04-01 09:00+00'),
     '2027-04-02 14:00+00', 'Ag View', 'AG_VIEW@x.pt') $q$) = 'ok');
select t.check('troca: a atual termina na troca e a do colega vai até ao fim original',
  (select array_agg(responsavel_email || ' ' || to_char(inicio at time zone 'UTC', 'DD HH24') || '-' || to_char(fim at time zone 'UTC', 'DD HH24') order by inicio)
         from public.agenda_demos where chassis = 'AG-AV2' and inicio >= '2027-04-01')
      = array['ag_edit@x.pt 01 09-02 14', 'ag_view@x.pt 02 14-05 18']);
select t.check('troca: momento fora da reserva ou para quem já a tem é recusado',
  t.sqlstate_of($q$ select public.agenda_passar((select id from public.agenda_demos where chassis = 'AG-AV2' and inicio = '2027-04-02 14:00+00'),
     '2027-04-06 10:00+00', 'Ag Edit', 'ag_edit@x.pt') $q$) = '22023'
  and t.sqlstate_of($q$ select public.agenda_passar((select id from public.agenda_demos where chassis = 'AG-AV2' and inicio = '2027-04-02 14:00+00'),
     '2027-04-03 10:00+00', 'Ag View', 'ag_view@x.pt') $q$) = '22023');
delete from public.agenda_demos where chassis = 'AG-AV2';
select t.back(); commit;
begin; select t.as_user('ag_view@x.pt');
select t.check('troca: só com edit',
  t.sqlstate_of($q$ select public.agenda_passar((select id from public.agenda_demos where chassis = 'AG-AV1' limit 1), now(), 'X') $q$) = '42501');
select t.back(); commit;


-- Sem data de fim (migração 20261222100000_agenda_sem_fim)
begin; select t.as_user('ag_edit@x.pt');
select t.check('sem fim: cria empréstimo sem data de fim',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, responsavel_nome)
     values ('AG-AV2', '2027-05-03 09:00+00', 'Ag Edit') $q$) = 'ok');
select t.check('sem fim: marcação posterior corta a sem fim (aceite)',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-05-10 09:00+00', '2027-05-10 12:00+00', 'Ag View') $q$) = 'ok');
select t.check('sem fim: marcação que começa antes e entra na sem fim é recusada',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-05-02 09:00+00', '2027-05-03 10:00+00', 'X') $q$) = '23P01');
select t.check('sem fim: outra sem fim no mesmo instante é recusada; dentro de uma com fim também',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, responsavel_nome)
     values ('AG-AV2', '2027-05-03 09:00+00', 'X') $q$) = '23P01'
  and t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, responsavel_nome)
     values ('AG-AV2', '2027-05-10 10:00+00', 'X') $q$) = '23P01');
select t.check('sem fim: sem fim que acaba cortada pela seguinte é aceite',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, responsavel_nome)
     values ('AG-AV2', '2027-05-10 12:00+00', 'Ag Edit') $q$) = 'ok');
select t.check('sem fim: a vista dá o fim efetivo (seguinte ou sem limite)',
  (select array_agg(to_char(inicio at time zone 'UTC', 'DD HH24') || '-' || coalesce(to_char(fim_efetivo at time zone 'UTC', 'DD HH24'), '∞') order by inicio)
     from public.agenda_demos_v where chassis = 'AG-AV2' and inicio >= '2027-05-01')
  = array['03 09-10 09', '10 09-10 12', '10 12-∞']);
select t.check('sem fim: troca de uma reserva sem fim',
  t.sqlstate_of($q$ select public.agenda_passar((select id from public.agenda_demos where chassis = 'AG-AV2' and inicio = '2027-05-10 12:00+00'),
     '2027-05-12 10:00+00', 'Ag View', 'ag_view@x.pt') $q$) = 'ok');
select t.check('sem fim: a atual termina na troca e a do colega fica sem fim',
  (select fim is null from public.agenda_demos where chassis = 'AG-AV2' and inicio = '2027-05-12 10:00+00')
  and (select fim = '2027-05-12 10:00+00' from public.agenda_demos where chassis = 'AG-AV2' and inicio = '2027-05-10 12:00+00'));
delete from public.agenda_demos where chassis = 'AG-AV2';
select t.back(); commit;
begin; select t.as_user('ag_nada@x.pt');
select t.check('sem fim: a vista respeita o acesso', (select count(*) from public.agenda_demos_v) = 0);
select t.back(); commit;


-- Pessoas da agenda: só o administrador gere a lista
insert into public.app_roles (name, is_admin, permissions_matriz) values ('Agenda Admin', true, '{}')
  on conflict (name) do update set is_admin = true;
insert into public.app_users (nome, email, perfil, local) values ('Ag Admin', 'ag_admin@x.pt', 'Agenda Admin', '["Aveiro"]');
delete from public.agenda_pessoas where email like 'ag\_%@x.pt';
begin; select t.as_user('ag_admin@x.pt');
select t.check('pessoas: admin acrescenta (email normalizado, autor)',
  t.sqlstate_of($q$ insert into public.agenda_pessoas (email, nome) values (' AG_View@x.pt ', ' Ag View ') $q$) = 'ok');
select t.check('pessoas: admin remove',
  t.sqlstate_of($q$ insert into public.agenda_pessoas (email, nome) values ('ag_nada@x.pt', 'Ag Nada') $q$) = 'ok'
  and t.dml($q$ delete from public.agenda_pessoas where email = 'ag_nada@x.pt' $q$) = 1);
select t.back(); commit;
select t.check('pessoas: gravado normalizado',
  (select nome = 'Ag View' and created_by = 'ag_admin@x.pt' from public.agenda_pessoas where email = 'ag_view@x.pt'));
begin; select t.as_user('ag_edit@x.pt');
select t.check('pessoas: quem edita a agenda lê mas não mexe na lista',
  (select count(*) from public.agenda_pessoas where email like 'ag\_%@x.pt') = 1
  and t.sqlstate_of($q$ insert into public.agenda_pessoas (email, nome) values ('ag_edit@x.pt', 'Ag Edit') $q$) = '42501'
  and t.dml($q$ delete from public.agenda_pessoas where email like 'ag\_%@x.pt' $q$) = 0);
select t.back(); commit;
begin; select t.as_user('ag_nada@x.pt');
select t.check('pessoas: sem acesso à agenda não lê', (select count(*) from public.agenda_pessoas) = 0);
select t.back(); commit;
delete from public.agenda_pessoas where email like 'ag\_%@x.pt';

-- Só consulta
begin; select t.as_user('ag_view@x.pt');
select t.check('view: lê as reservas', (select count(*) from public.agenda_demos where chassis like 'AG-%') = 2);
select t.check('view: não cria, não altera, não apaga',
  t.sqlstate_of($q$ insert into public.agenda_demos (chassis, inicio, fim, responsavel_nome)
     values ('AG-AV2', '2027-03-01 09:00+00', '2027-03-01 10:00+00', 'X') $q$) = '42501'
  and t.dml($q$ update public.agenda_demos set notas = 'x' where chassis like 'AG-%' $q$) = 0
  and t.dml($q$ delete from public.agenda_demos where chassis like 'AG-%' $q$) = 0);
select t.back(); commit;

-- Sem acesso
begin; select t.as_user('ag_nada@x.pt');
select t.check('sem acesso: não vê nada', (select count(*) from public.agenda_demos) = 0);
select t.back(); commit;
begin; select t.as_anon();
select t.check('anon: sem acesso à tabela nem à função',
  not has_table_privilege('anon', 'public.agenda_demos', 'select')
  and not has_table_privilege('anon', 'public.agenda_demos_v', 'select')
  and not has_function_privilege('anon', 'public.agenda_viaturas(text)', 'execute')
  and not has_function_privilege('anon', 'public.agenda_passar(uuid, timestamptz, text, text)', 'execute'));
select t.back(); commit;

delete from public.agenda_demos where chassis like 'AG-%';
delete from public.viaturas where chassis like 'AG-%';

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'agenda: % falhas', f;
  if f > 0 then raise exception 'agenda falhou'; end if; end $$;
