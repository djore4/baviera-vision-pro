-- Retail ⇒ GAR (migração 20261229100000): a transição para Retail passa nGAR a GAR.
\set ON_ERROR_STOP on

delete from t.results;

insert into public.control_records (status, gar, chas, obs) values
  ('Matricula', 'nGAR', 'RG-1', 'rg'),
  ('Matricula', 'GAR',  'RG-2', 'rg'),
  ('Matricula', null,   'RG-3', 'rg'),
  ('Retail',    'nGAR', 'RG-4', 'rg'),
  ('Carteira',  'nGAR', 'RG-5', 'rg');

update public.control_records set status = 'Retail' where chas in ('RG-1', 'RG-2', 'RG-3');
select t.check('VN: nGAR que passa a Retail fica GAR',
  (select gar from public.control_records where chas = 'RG-1') = 'GAR');
select t.check('VN: GAR fica GAR e sem garantia fica sem garantia',
  (select gar from public.control_records where chas = 'RG-2') = 'GAR'
  and (select gar from public.control_records where chas = 'RG-3') is null);

update public.control_records set status = 'Retail', obs = 'rg2' where chas = 'RG-4';
select t.check('VN: um registo que já era Retail não muda (só a transição conta)',
  (select gar from public.control_records where chas = 'RG-4') = 'nGAR');

update public.control_records set gar = 'nGAR' where chas = 'RG-1';
select t.check('VN: depois da transição o GAR continua editável à mão',
  (select gar from public.control_records where chas = 'RG-1') = 'nGAR');

update public.control_records set status = 'Matricula' where chas = 'RG-5';
select t.check('VN: outras transições não mexem no GAR',
  (select gar from public.control_records where chas = 'RG-5') = 'nGAR');

insert into public.control_records (status, gar, chas, obs) values ('Retail', 'nGAR', 'RG-6', 'rg');
select t.check('VN: inserir já como Retail (repor backup) não mexe no GAR',
  (select gar from public.control_records where chas = 'RG-6') = 'nGAR');

insert into public.control_records_vu (status, gar, chas) values ('CARTEIRA', 'nGAR', 'RGV-1');
update public.control_records_vu set status = 'RETAIL' where chas = 'RGV-1';
select t.check('VU: nGAR que passa a RETAIL fica GAR',
  (select gar from public.control_records_vu where chas = 'RGV-1') = 'GAR');

delete from public.control_records where obs in ('rg', 'rg2');
delete from public.control_records_vu where chas = 'RGV-1';

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'retail-gar: % falhas', f;
  if f > 0 then raise exception 'retail-gar falhou'; end if; end $$;
