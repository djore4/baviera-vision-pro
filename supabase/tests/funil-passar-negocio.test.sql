-- Funil VN: passar a Carteira é um pedido que o administrador decide (20261227100000_funil_passar_a_negocio).
\set ON_ERROR_STOP on
delete from t.results;

create or replace function t.erro_de(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function t.erro_de(text) to anon, authenticated;

insert into public.app_roles (name, is_admin, permissions) values
  ('FPN Edit', false, '{"funil": "edit"}'), ('FPN View', false, '{"funil": "view"}'), ('FPN Admin', true, '{}')
  on conflict (name) do update set permissions = excluded.permissions, is_admin = excluded.is_admin;
insert into public.app_users (nome, email, perfil) values
  ('Quim Zebra', 'fpn_qz@x.pt', 'FPN Edit'), ('Xana Yara', 'fpn_xy@x.pt', 'FPN Edit'),
  ('Wanda Kol', 'fpn_wk@x.pt', 'FPN View'), ('Chefe Adm', 'fpn_adm@x.pt', 'FPN Admin')
  on conflict (email) do update set perfil = excluded.perfil, nome = excluded.nome;

insert into public.control_records (id, status, resp, type, model, version, id_cliente, obs) values
  ('00000000-0000-4000-8000-00000000f001', 'Quente',   'QZ', 'VN', 'iX1', 'eDrive20', 'Cliente Um',   'fpn'),
  ('00000000-0000-4000-8000-00000000f002', 'Quente',   'QZ', 'VN', '',    'X',        'Sem modelo',   'fpn'),
  ('00000000-0000-4000-8000-00000000f003', 'Carteira', 'QZ', 'VN', 'X1',  '',         'Em carteira',  'fpn'),
  ('00000000-0000-4000-8000-00000000f004', 'Morno',    'QZ', 'VN', 'X3',  '',         'A rejeitar',   'fpn'),
  ('00000000-0000-4000-8000-00000000f005', 'Frio',     'QZ', 'VN', 'X5',  '',         'A eliminar',   'fpn'),
  ('00000000-0000-4000-8000-00000000f006', 'Frio',     'WK', 'VN', 'X5',  '',         'De consulta',  'fpn'),
  ('00000000-0000-4000-8000-00000000f007', 'Frio',     'QZ', 'VN', 'X7',  '',         'Movido à mão', 'fpn');

-- pedir(n, mês, dias antes de hoje da data de negócio)
create or replace function t.pedir(n int, mes text default '2099/01', d int default 0) returns text language sql as $$
  select t.erro_de(format('select public.funil_pedir_carteira(%L, (now() at time zone ''Europe/Lisbon'')::date - %s, %L, %L)',
    '00000000-0000-4000-8000-00000000f00' || n, d, mes, 'nota do vendedor')) $$;
grant execute on function t.pedir(int, text, int) to authenticated;

begin;
select t.as_user('fpn_xy@x.pt');
select t.check('colega: não pede pelo negócio de outro', t.pedir(1) = 'negocio_invalido');
select t.back(); commit;
begin;
select t.as_user('fpn_wk@x.pt');
select t.check('só consulta: não pede nem pelo seu', t.pedir(6) = 'negocio_invalido');
select t.back(); commit;

begin;
select t.as_user('fpn_qz@x.pt');
select t.check('pedido: negócio já em carteira recusado', t.pedir(3) = 'negocio_invalido');
select t.check('pedido: sem modelo recusado', t.pedir(2) = 'negocio_incompleto');
select t.check('pedido: mês passado ou mal escrito recusado', t.pedir(1, '2020/01') = 'mes_invalido' and t.pedir(1, '2099') = 'mes_invalido');
select t.check('pedido: data de negócio futura recusada', t.pedir(1, '2099/01', -1) = 'data_neg_invalida');
select t.check('pedido: aceite (sem acesso ao Diário)', t.pedir(1) = 'ok' and t.pedir(4) = 'ok' and t.pedir(5) = 'ok' and t.pedir(7) = 'ok');
select t.check('pedido: um só pendente por negócio', t.pedir(1) = 'pedido_pendente');
select t.check('pedido: vê os seus', (select count(*) = 4 from public.painel_pedidos where tipo = 'carteira'));
select t.check('pedido: o negócio não sai do funil', (select status = 'Quente' from public.control_records where id_cliente = 'Cliente Um'));
select t.check('vendedor: continua sem mover à mão para Carteira',
  t.dml($q$ update public.control_records set status = 'Carteira' where id_cliente = 'Cliente Um' $q$) = -1);
select t.check('vendedor: não decide',
  t.erro_de('select public.painel_decidir((select id from public.painel_pedidos limit 1), true)') = 'so_admin');
select t.check('vendedor: não escreve pedidos diretamente',
  t.dml($q$ update public.painel_pedidos set estado = 'aprovado' $q$) = -1);
select t.check('à espera: continua a editar e a eliminar',
  t.dml($q$ update public.control_records set version = 'xDrive30' where id_cliente = 'Cliente Um' $q$) = 1
  and t.dml($q$ delete from public.control_records where id_cliente = 'A eliminar' $q$) = 1);
select t.back(); commit;

select t.check('notificação à administração, uma por pedido',
  (select count(*) = 4 and bool_and(body like '%nota do vendedor%' and link = '/painel') from public.notifications
    where audience = '@admin' and created_by = 'fpn_qz@x.pt' and title = 'Funil · pedido de aprovação'));
select t.check('descrição acompanha a edição',
  (select descricao = 'Cliente Um · iX1 xDrive30 (QZ)' from public.painel_pedidos where chave like '%f001'));
select t.check('negócio eliminado fecha o pedido',
  (select estado = 'rejeitado' and nota_decisao = 'Negócio eliminado' from public.painel_pedidos where chave like '%f005'));

begin;
select t.as_user('fpn_adm@x.pt');
select t.check('admin: move à mão', t.dml($q$ update public.control_records set status = 'Carteira' where id_cliente = 'Movido à mão' $q$) = 1);
select t.check('admin: aprova', t.erro_de($q$ select public.painel_decidir((select id from public.painel_pedidos where chave like '%f001'), true) $q$) = 'ok');
select t.check('admin: rejeita com nota', t.erro_de($q$ select public.painel_decidir((select id from public.painel_pedidos where chave like '%f004'), false, 'falta sinal') $q$) = 'ok');
select t.check('admin: não decide duas vezes', t.erro_de($q$ select public.painel_decidir((select id from public.painel_pedidos where chave like '%f001'), false) $q$) = 'pedido_decidido');
select t.back(); commit;

select t.check('aprovado: em Carteira com data de negócio e mês',
  (select status = 'Carteira' and mes1 = '2099/01' and neg = (now() at time zone 'Europe/Lisbon')::date from public.control_records where id_cliente = 'Cliente Um')
  and (select estado = 'aprovado' and decidido_por = 'fpn_adm@x.pt' and nota_decisao is null from public.painel_pedidos where chave like '%f001'));
select t.check('rejeitado: fica onde estava', (select status = 'Morno' and neg is null from public.control_records where id_cliente = 'A rejeitar'));
select t.check('movido à mão: pedido fechado como aprovado', (select estado = 'aprovado' from public.painel_pedidos where chave like '%f007'));
select t.check('vendedor avisado das duas decisões, com link para o Funil',
  (select count(*) = 2 and bool_or(title = 'Funil · pedido aprovado') and bool_or(title = 'Funil · pedido rejeitado' and body like '%falta sinal%')
     and bool_and(link = '/negocio/funil') from public.notifications where recipient_email = 'fpn_qz@x.pt'));

begin;
select t.as_user('fpn_qz@x.pt');
select t.check('em Carteira: o vendedor já não edita nem elimina',
  t.dml($q$ update public.control_records set version = 'hack' where id_cliente = 'Cliente Um' $q$) = 0
  and t.dml($q$ delete from public.control_records where id_cliente = 'Cliente Um' $q$) = 0);
select t.check('rejeitado: pode voltar a pedir', t.pedir(4) = 'ok');
select t.back(); commit;

delete from public.control_records where obs = 'fpn';
delete from public.painel_pedidos where created_by = 'fpn_qz@x.pt';
delete from public.notifications where created_by in ('fpn_qz@x.pt', 'fpn_adm@x.pt');

do $$
declare total int := (select count(*) from t.results);
        fails int := (select count(*) from t.results where not ok);
        quais text := (select string_agg(r::text, E'\n') from t.results r where not ok);
begin
  raise notice 'funil-passar-negocio: % verificações, % falhas %', total, fails, quais;
  if fails > 0 then raise exception 'funil-passar-negocio: % verificações falharam', fails; end if;
end $$;
