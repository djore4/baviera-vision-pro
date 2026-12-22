-- Funil VU: o vendedor escreve só os seus negócios (migração 20261226100000_funil_vu_vendedor_escrita).
\set ON_ERROR_STOP on
delete from t.results;

insert into public.app_roles (name, is_admin, permissions) values
  ('Funil VU Edit', false, '{"funil-vu": "edit"}'),
  ('Funil VU View', false, '{"funil-vu": "view"}'),
  ('Funil VN Só',   false, '{"funil": "edit"}')
  on conflict (name) do update set permissions = excluded.permissions;
insert into public.app_users (nome, email, perfil) values
  ('Quim Xisto', 'fvu_qx@x.pt', 'Funil VU Edit'),
  ('Vera Xisto', 'fvu_vx@x.pt', 'Funil VU View'),
  ('Kiko Xisto', 'fvu_kx@x.pt', 'Funil VN Só')
  on conflict (email) do update set perfil = excluded.perfil, nome = excluded.nome;

delete from public.control_records_vu where obs like 'fvu:%';
insert into public.control_records_vu (status, resp, obs) values
  ('FRIO',     'QX', 'fvu: meu'),
  ('MORNO',    'AB', 'fvu: colega'),
  ('CARTEIRA', 'QX', 'fvu: meu em carteira'),
  ('FRIO',     'VX', 'fvu: do vx'),
  ('FRIO',     'KX', 'fvu: do kx');

begin;
select t.as_user('fvu_qx@x.pt');
select t.check('qx: edita e muda de estado o seu negócio',
  t.dml($q$ update public.control_records_vu set status = 'QUENTE' where obs = 'fvu: meu' $q$) = 1);
select t.check('qx: cria negócio seu',
  t.dml($q$ insert into public.control_records_vu (status, resp, obs) values ('FRIO', 'QX', 'fvu: novo') $q$) = 1);
select t.check('qx: elimina o seu negócio',
  t.dml($q$ delete from public.control_records_vu where obs = 'fvu: novo' $q$) = 1);
select t.check('qx: NÃO cria para outro nem fora do funil',
  t.dml($q$ insert into public.control_records_vu (status, resp, obs) values ('FRIO', 'AB', 'fvu: x') $q$) = -1
  and t.dml($q$ insert into public.control_records_vu (status, resp, obs) values ('RETAIL', 'QX', 'fvu: x') $q$) = -1);
select t.check('qx: NÃO toca em negócio de colega nem em carteira',
  t.dml($q$ update public.control_records_vu set cliente = 'hack' where obs in ('fvu: colega', 'fvu: meu em carteira') $q$) = 0
  and t.dml($q$ delete from public.control_records_vu where obs in ('fvu: colega', 'fvu: meu em carteira') $q$) = 0);
select t.check('qx: NÃO passa o negócio a outro nem o tira do funil',
  t.dml($q$ update public.control_records_vu set resp = 'AB' where obs = 'fvu: meu' $q$) = -1
  and t.dml($q$ update public.control_records_vu set status = 'CARTEIRA' where obs = 'fvu: meu' $q$) = -1);
select t.check('qx: funil VU não dá escrita no VN',
  t.dml($q$ insert into public.control_records (status, resp, obs) values ('Frio', 'QX', 'fvu: vn') $q$) = -1);
select t.back();
commit;

begin;
select t.as_user('fvu_vx@x.pt');
select t.check('funil VU em consulta: não escreve',
  t.dml($q$ update public.control_records_vu set cliente = 'hack' where obs = 'fvu: do vx' $q$) = 0
  and t.dml($q$ insert into public.control_records_vu (status, resp, obs) values ('FRIO', 'VX', 'fvu: x') $q$) = -1);
select t.back();
commit;

begin;
select t.as_user('fvu_kx@x.pt');
select t.check('funil VN em edição não dá escrita no VU',
  t.dml($q$ update public.control_records_vu set cliente = 'hack' where obs = 'fvu: do kx' $q$) = 0
  and t.dml($q$ insert into public.control_records_vu (status, resp, obs) values ('FRIO', 'KX', 'fvu: x') $q$) = -1);
select t.back();
commit;

delete from public.control_records_vu where obs like 'fvu:%';

do $$
declare total int := (select count(*) from t.results);
        fails int := (select count(*) from t.results where not ok);
begin
  raise notice 'funil-vu-vendedor: % verificações, % falhas', total, fails;
  if fails > 0 then raise exception 'funil-vu-vendedor: % verificações falharam', fails; end if;
end $$;
