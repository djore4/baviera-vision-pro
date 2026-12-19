-- Lembretes do Diário (migração 20261223100000): cada um só os seus; disparo cria a notificação.
\set ON_ERROR_STOP on
delete from t.results;
delete from public.lembretes;
delete from public.notification_reads; delete from public.notifications;
insert into public.app_users (nome, email, perfil) values
  ('Lem A', 'Lem_A@x.pt', 'Vendedor VN'),
  ('Lem B', 'lem_b@x.pt', 'Vendedor VN')
  on conflict (email) do update set perfil = excluded.perfil;

begin;
select t.as_user('Lem_A@x.pt');
insert into public.lembretes (texto, quando) values ('Ligar ao Rui', now() - interval '1 minute');
insert into public.lembretes (texto, quando) values ('Futuro', now() + interval '1 day');
select t.check('vendedor: cria os seus (dono = o próprio, em minúsculas) e vê-os',
  t.n('lembretes') = 2 and (select bool_and(user_email = 'lem_a@x.pt') from public.lembretes));
select t.back();
commit;

begin;
select t.as_user('lem_b@x.pt');
select t.check('outro utilizador: não vê os lembretes alheios', t.n('lembretes') = 0);
update public.lembretes set texto = 'x';
delete from public.lembretes;
select t.back();
commit;
select t.check('outro utilizador: não altera nem apaga os alheios',
  (select count(*) from public.lembretes where texto <> 'x') = 2);

begin;
select t.as_user('lem_b@x.pt');
do $$ begin
  insert into public.lembretes (texto, quando, user_email) values ('Intruso', now(), 'lem_a@x.pt');
  raise exception 'devia falhar';
exception when insufficient_privilege then null; end $$;
select t.check('não cria lembretes em nome de outro, nem corre o disparo',
  not has_function_privilege('authenticated', 'public.lembretes_disparar()', 'execute'));
select t.back();
commit;

create temp table r as select public.lembretes_disparar() as n;
select t.check('disparo: só o vencido, notificação dirigida ao dono com link para o Diário',
  (select n from r) = 1
  and (select count(*) from public.notifications) = 1
  and (select recipient_email || '|' || title || '|' || body || '|' || link from public.notifications)
      = 'lem_a@x.pt|⏰ Lembrete|Ligar ao Rui|/painel'
  and (select notification_id is not null and disparado_em is not null from public.lembretes where texto = 'Ligar ao Rui'));
update r set n = public.lembretes_disparar();
select t.check('idempotente: não repete', (select n from r) = 0 and (select count(*) from public.notifications) = 1);

begin;
select t.as_user('lem_a@x.pt');
select t.check('dono: vê a notificação do lembrete', t.n('notifications') = 1);
select t.back();
commit;
begin;
select t.as_user('lem_b@x.pt');
select t.check('outro: não vê a notificação do lembrete alheio', t.n('notifications') = 0);
select t.back();
commit;

delete from public.lembretes; delete from public.notifications;
delete from public.app_users where email in ('Lem_A@x.pt', 'lem_b@x.pt');
drop table r;

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'lembretes: % falhas', f;
  if f > 0 then raise exception 'lembretes falhou'; end if; end $$;
