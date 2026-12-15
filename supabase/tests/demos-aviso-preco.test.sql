-- Demos de Aveiro: aviso de revisão de preço a cada 30 dias (migração 20261217100000).
\set ON_ERROR_STOP on
delete from t.results;

delete from public.demos_avisos_preco;
delete from public.notification_reads; delete from public.notifications;
delete from public.viaturas where chassis like 'AP%';
-- As viaturas das outras suites ficam fora (sem data de matrícula não contam).
update public.viaturas set data_matricula = null where chassis not like 'AP%';
-- Datas relativas a 2027-03-01 (p_hoje).
insert into public.viaturas (chassis, matricula, modelo, versao, local, marca, estado_negocio, data_matricula, reserva_expira) values
  ('AP-29',  'AA-00-01', 'X1', 'sDrive18d', '["Aveiro"]', 'BMW', 'VD', date '2027-03-01' - 29, null),
  ('AP-30',  'AA-00-02', 'X1', null,        '["Aveiro"]', '["BMW"]', 'VD', date '2027-03-01' - 30, null),
  ('AP-95',  'AA-00-03', 'iX', null,        '["Aveiro"]', 'BMW', 'VD', date '2027-03-01' - 95, now() + interval '1 day'),
  ('AP-400', 'AA-00-04', 'i4', null,        '["Aveiro", "Feira"]', 'BMW', null, date '2027-03-01' - 400, null),
  ('AP-FEI', 'AA-00-05', 'X3', null,        '["Feira"]',  'BMW', 'VD', date '2027-03-01' - 60, null),
  ('AP-VU',  'AA-00-06', 'X3', null,        '["Aveiro"]', 'BMW', 'VU', date '2027-03-01' - 60, null),
  ('AP-MOT', 'AA-00-07', 'R 1300', null,    '["Aveiro"]', '["BMW Motorrad"]', 'VD', date '2027-03-01' - 60, null),
  ('AP-NUL', null,       'X5', null,        '["Aveiro"]', 'BMW', 'VD', null, null);

-- (a função escreve; as verificações leem noutra instrução, para verem o que ela gravou)
create temp table r as select public.demos_avisos_revisao_preco(date '2027-03-01') as n;
select t.check('1.ª corrida: avisa só demos de Aveiro com ≥30 dias, o marco atual de cada uma',
  (select n from r) = 3
  and (select array_agg(chassis || ':' || marco order by chassis) from public.demos_avisos_preco)
      = array['AP-30:30', 'AP-400:180', 'AP-95:90']);
select t.check('aviso: @admin, link para a viatura, texto com marco e reserva',
  (select count(*) from public.notifications where audience = '@admin') = 3
  and (select link from public.notifications where title like '%(90 dias)') = '/demos?chassis=AP-95'
  and (select body from public.notifications where title like '%(90 dias)') like 'iX — AA-00-03 · 95 dias%marco 3 de 6%reservada%'
  and (select body from public.notifications where title like '%(30 dias)') like 'X1 — AA-00-02 · 30 dias%marco 1 de 6%'
  and (select body from public.notifications where title like '%(180 dias)') like '%400 dias%marco 6 de 6%'
  and (select count(*) from public.demos_avisos_preco where notification_id is null) = 0);
update r set n = public.demos_avisos_revisao_preco(date '2027-03-01');
select t.check('idempotente: correr outra vez no mesmo dia não repete',
  (select n from r) = 0 and (select count(*) from public.notifications) = 3);
update r set n = public.demos_avisos_revisao_preco(date '2027-03-02');
select t.check('dia seguinte: a de 29 dias chega aos 30; as outras não repetem',
  (select n from r) = 1
  and exists (select 1 from public.demos_avisos_preco where chassis = 'AP-29' and marco = 30));
update r set n = public.demos_avisos_revisao_preco(date '2027-04-01');
select t.check('30 dias depois: novo marco (60/120); acima de 180 nunca mais',
  (select n from r) = 3
  and (select array_agg(chassis || ':' || marco order by chassis, marco) from public.demos_avisos_preco)
      = array['AP-29:30', 'AP-29:60', 'AP-30:30', 'AP-30:60', 'AP-400:180', 'AP-95:90', 'AP-95:120']);

begin;
select t.as_user('admin_role@x.pt');
select t.check('administrador: vê os avisos e o registo', t.n('notifications') = 7 and t.n('demos_avisos_preco') = 7);
select t.back();
commit;
begin;
select t.as_user('gs_aveiro@x.pt');
select t.check('não administrador: não vê os avisos nem o registo, nem corre a função',
  t.n('notifications') = 0 and t.n('demos_avisos_preco') = 0
  and not has_function_privilege('authenticated', 'public.demos_avisos_revisao_preco(date)', 'execute'));
select t.back();
commit;

delete from public.viaturas where chassis like 'AP%';
drop table r;

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'demos-aviso-preco: % falhas', f;
  if f > 0 then raise exception 'demos-aviso-preco falhou'; end if; end $$;
