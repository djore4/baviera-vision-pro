-- Qualidade (migração 20261225100000): RLS pela chave 'qualidade', histórico por trigger,
-- pontos de situação. Migração 20261226100000: tema 'instalacoes', leitura (sem escrita) pela
-- chave 'instalacoes' e sem fecho automático quando a ocorrência fica resolvida.
-- Corre depois das restantes suites (usa o schema t e o admin_role@x.pt criados por elas).
\set ON_ERROR_STOP on

delete from t.results;
delete from public.qualidade_acoes; delete from public.qualidade_auditorias;
insert into public.app_roles (name, is_admin, permissions) values
  ('Qual Ver',    false, '{"qualidade": "view"}'),
  ('Qual Editar', false, '{"qualidade": "edit", "instalacoes": "edit"}'),
  ('Sem Qual',    false, '{"funil": "view"}'),
  ('So Instal',   false, '{"instalacoes": "edit"}')
  on conflict (name) do update set permissions = excluded.permissions;
insert into public.app_users (nome, email, perfil) values
  ('Só ver', 'qual_view@x.pt', 'Qual Ver'), ('Editor', 'qual_edit@x.pt', 'Qual Editar'),
  ('Sem acesso', 'qual_none@x.pt', 'Sem Qual'), ('Instalações', 'qual_inst@x.pt', 'So Instal')
  on conflict (email) do update set perfil = excluded.perfil;

-- ── Escrita e histórico ─────────────────────────────────────────────────────────
begin;
select t.as_user('qual_edit@x.pt');
select t.check('edit: regista auditoria e ação',
  t.dml($q$ insert into public.qualidade_auditorias (equipa, resultado) values ('Equipa A', 80) $q$) = 1
  and t.dml($q$ insert into public.qualidade_acoes (titulo, responsavel, prazo, auditoria_id)
                select 'Ação 1', '  Ana ', current_date + 5, id from public.qualidade_auditorias $q$) = 1);
select t.check('edit: muda estado, responsável e prazo',
  t.dml($q$ update public.qualidade_acoes set estado = 'em_curso', responsavel = 'Rui', prazo = current_date + 10 $q$) = 1);
select t.check('edit: acrescenta um ponto de situação',
  t.dml($q$ insert into public.qualidade_historico (acao_id, tipo, texto) select id, 'nota', 'Ponto 1' from public.qualidade_acoes $q$) = 1);
do $$ begin
  insert into public.qualidade_historico (acao_id, tipo, texto) select id, 'estado', 'forjado' from public.qualidade_acoes;
  raise exception 'devia falhar';
exception when insufficient_privilege then null; end $$;
select t.back();
commit;

select t.check('trigger: quem criou vem do token e o responsável fica limpo',
  (select count(*) from public.qualidade_acoes where criada_por = 'qual_edit@x.pt' and responsavel = 'Rui') = 1);
select t.check('histórico: criada, estado, responsável, prazo e nota (sem registos forjados)',
  (select string_agg(tipo, ',' order by tipo) from public.qualidade_historico) = 'criada,estado,nota,prazo,responsavel'
  and (select autor from public.qualidade_historico where tipo = 'nota') = 'qual_edit@x.pt');

-- ── Leitura e limites ───────────────────────────────────────────────────────────
begin;
select t.as_user('qual_view@x.pt');
select t.check('view: lê ações, histórico e auditorias',
  t.n('qualidade_acoes') = 1 and t.n('qualidade_historico') = 5 and t.n('qualidade_auditorias') = 1);
select t.check('view: não regista', not t.can_insert('qualidade_acoes'));
select t.check('view: não altera',
  t.dml($q$ update public.qualidade_acoes set estado = 'fechada' $q$) = 0);
select t.back();
commit;

begin;
select t.as_user('qual_none@x.pt');
select t.check('sem a chave: não vê nada',
  t.n('qualidade_acoes') = 0 and t.n('qualidade_historico') = 0 and t.n('qualidade_auditorias') = 0);
select t.back();
commit;

begin;
select t.as_user('qual_edit@x.pt');
select t.check('edit: não apaga (só administrador)',
  t.dml($q$ delete from public.qualidade_acoes $q$) = 0 and t.dml($q$ delete from public.qualidade_auditorias $q$) = 0);
-- Instalações ↔ Qualidade: o controlo é da Qualidade
select t.check('edit: liga a ação a uma ocorrência e resolve-a',
  t.dml($q$ insert into public.instalacoes_ocorrencias (piso, x, y, titulo, intervencao) values ('piso-0', .5, .5, 'Q', 'Q') $q$) = 1
  and t.dml($q$ update public.qualidade_acoes set ocorrencia_id = (select id from public.instalacoes_ocorrencias where titulo = 'Q') $q$) = 1
  and t.dml($q$ update public.instalacoes_ocorrencias set estado = 'resolvida' where titulo = 'Q' $q$) = 1
  and t.dml($q$ insert into public.qualidade_acoes (titulo, tema) values ('Inst', 'instalacoes') $q$) = 1
  and t.dml($q$ insert into public.qualidade_acoes (titulo, tema) values ('Outra', 'kaizen') $q$) = 1);
select t.back();
commit;
select t.check('ocorrência resolvida já não fecha a ação ligada',
  (select count(*) from public.qualidade_acoes where ocorrencia_id is not null and estado <> 'fechada') = 1
  and (select count(*) from public.qualidade_historico where tipo = 'estado' and para = 'fechada') = 0);

begin;
select t.as_user('qual_inst@x.pt');
select t.check('só Instalações: lê as ações de instalações (tema ou ocorrência), não as outras',
  t.n('qualidade_acoes') = 2 and (select count(*) from public.qualidade_acoes where titulo = 'Outra') = 0);
select t.check('só Instalações: não cria, não altera, não apaga',
  t.sqlstate_of($q$ insert into public.qualidade_acoes (titulo, tema) values ('X', 'instalacoes') $q$) = '42501'
  and t.dml($q$ update public.qualidade_acoes set estado = 'fechada' $q$) = 0
  and t.dml($q$ delete from public.qualidade_acoes $q$) = 0);
select t.back();
commit;
delete from public.qualidade_acoes where titulo in ('Inst', 'Outra');

begin;
select t.as_user('admin_role@x.pt');
select t.check('admin: apaga ações (histórico vai junto) e auditorias',
  t.dml($q$ delete from public.qualidade_acoes $q$) = 1 and t.dml($q$ delete from public.qualidade_auditorias $q$) = 1);
select t.back();
commit;
select t.check('histórico apagado com a ação', (select count(*) from public.qualidade_historico) = 0);

delete from public.instalacoes_ocorrencias where titulo = 'Q';
delete from public.app_users where email in ('qual_view@x.pt', 'qual_edit@x.pt', 'qual_none@x.pt', 'qual_inst@x.pt');
delete from public.app_roles where name in ('Qual Ver', 'Qual Editar', 'Sem Qual', 'So Instal');

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'qualidade: % falhas', f;
  if f > 0 then raise exception 'qualidade falhou'; end if; end $$;
