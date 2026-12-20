-- Qualidade (migração 20261225100000): RLS pela chave 'qualidade', histórico por trigger,
-- pontos de situação e fecho das ações quando a ocorrência de Instalações fica resolvida.
-- Corre depois das restantes suites (usa o schema t e o admin_role@x.pt criados por elas).
\set ON_ERROR_STOP on

delete from t.results;
delete from public.qualidade_acoes; delete from public.qualidade_auditorias;
insert into public.app_roles (name, is_admin, permissions) values
  ('Qual Ver',    false, '{"qualidade": "view"}'),
  ('Qual Editar', false, '{"qualidade": "edit", "instalacoes": "edit"}'),
  ('Sem Qual',    false, '{"funil": "view"}'),
  ('Qualidade',   false, '{"funil": "view"}')
  on conflict (name) do update set permissions = excluded.permissions;
insert into public.app_users (nome, email, perfil) values
  ('Só ver', 'qual_view@x.pt', 'Qual Ver'), ('Editor', 'qual_edit@x.pt', 'Qual Editar'),
  ('Sem acesso', 'qual_none@x.pt', 'Sem Qual'), ('Perfil Qualidade', 'qual_q@x.pt', 'Qualidade')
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
-- Instalações → Qualidade
select t.check('edit: liga a ação a uma ocorrência e resolve-a',
  t.dml($q$ insert into public.instalacoes_ocorrencias (piso, x, y, titulo, intervencao) values ('piso-0', .5, .5, 'Q', 'Q') $q$) = 1
  and t.dml($q$ update public.qualidade_acoes set ocorrencia_id = (select id from public.instalacoes_ocorrencias where titulo = 'Q') $q$) = 1
  and t.dml($q$ update public.instalacoes_ocorrencias set estado = 'resolvida' where titulo = 'Q' $q$) = 1);
select t.back();
commit;
select t.check('ocorrência resolvida fecha a ação ligada, com data e histórico',
  (select estado = 'fechada' and fechada_em = current_date from public.qualidade_acoes)
  and (select count(*) from public.qualidade_historico where tipo = 'estado' and para = 'fechada') = 1);

begin;
select t.as_user('admin_role@x.pt');
select t.check('admin: apaga ações (histórico vai junto) e auditorias',
  t.dml($q$ delete from public.qualidade_acoes $q$) = 1 and t.dml($q$ delete from public.qualidade_auditorias $q$) = 1);
select t.back();
commit;
select t.check('histórico apagado com a ação', (select count(*) from public.qualidade_historico) = 0);

-- ── Aviso de ações atrasadas (migração 20261227100000) ──────────────────────────
delete from public.notifications where link = '/qualidade';
insert into public.qualidade_acoes (titulo, prazo, estado) values
  ('Atrasada', current_date - 2, 'aberta'), ('No prazo', current_date + 2, 'aberta'),
  ('Fechada antiga', current_date - 5, 'fechada'), ('Sem prazo', null, 'em_curso');
select t.check('atrasos: avisa só a ação ativa com prazo ultrapassado', public.qualidade_notificar_atrasos() = 1);
select t.check('atrasos: marca a ação como avisada',
  (select atraso_notificado_em is not null from public.qualidade_acoes where titulo = 'Atrasada'));
select t.check('atrasos: vai para administradores e perfil Qualidade, não para os outros',
  exists (select 1 from public.notifications where link = '/qualidade' and recipient_email = 'admin_role@x.pt')
  and exists (select 1 from public.notifications where link = '/qualidade' and recipient_email = 'qual_q@x.pt')
  and not exists (select 1 from public.notifications where link = '/qualidade' and recipient_email in ('qual_edit@x.pt', 'qual_view@x.pt', 'qual_none@x.pt')));
select t.check('atrasos: só uma vez por ação',
  public.qualidade_notificar_atrasos() = 0);
update public.qualidade_acoes set prazo = current_date - 1 where titulo = 'Atrasada';
select t.check('atrasos: prazo novo volta a avisar',
  public.qualidade_notificar_atrasos() = 1);
begin;
select t.as_user('qual_edit@x.pt');
select t.check('atrasos: utilizadores não correm o aviso',
  t.sqlstate_of($q$ select public.qualidade_notificar_atrasos() $q$) = '42501');
select t.back();
commit;
delete from public.notifications where link = '/qualidade';
delete from public.qualidade_acoes;

delete from public.instalacoes_ocorrencias where titulo = 'Q';
delete from public.app_users where email in ('qual_view@x.pt', 'qual_edit@x.pt', 'qual_none@x.pt', 'qual_q@x.pt');
delete from public.app_roles where name in ('Qual Ver', 'Qual Editar', 'Sem Qual', 'Qualidade');

do $$ declare f int := (select count(*) from t.results where not ok); begin
  raise notice 'qualidade: % falhas', f;
  if f > 0 then raise exception 'qualidade falhou'; end if; end $$;
