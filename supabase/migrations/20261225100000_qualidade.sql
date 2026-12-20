-- Qualidade (área Transversal): ações de qualidade e melhoria contínua e auditorias.
--
-- Substitui a gestão por email das pendências de qualidade (não conformidades do Retail
-- Standard, auditorias Kaizen, SST, resíduos, imagem, pedidos de compra, formação, pedidos
-- de indicadores). Cada ação tem dono, prazo e estado; o histórico guarda os pontos de
-- situação e as mudanças. Uma ação pode sair de uma auditoria e pode ligar-se a uma
-- ocorrência do tab Instalações (o que é físico continua a ser gerido lá): quando a
-- ocorrência fica resolvida, as ações ligadas ainda abertas fecham sozinhas.
--
-- Acesso: tab 'qualidade' da matriz de funções. 'view' lê; 'edit' regista e altera e
-- acrescenta pontos de situação. Apagar ações e auditorias é só do administrador.
-- Na criação nenhuma função tem a chave: só os administradores veem o tab.
-- Idempotente.

-- ── 1. Auditorias ──────────────────────────────────────────────────────────────
create table if not exists public.qualidade_auditorias (
  id          uuid primary key default gen_random_uuid(),
  data        date not null default current_date,
  tipo        text not null default 'kaizen_n1'
              check (tipo in ('kaizen_n1', 'kaizen_n2', 'retail_standard', 'pgo', 'outra')),
  equipa      text not null check (btrim(equipa) <> ''),   -- "Supervisão", "Vendas Motorrad"…
  local       text,
  resultado   numeric(5, 1) check (resultado is null or resultado between 0 and 100),  -- %
  maturidade  text,                                        -- "Autónomo"…
  obs         text,
  criada_por  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists qualidade_auditorias_data_idx on public.qualidade_auditorias (data desc);

-- ── 2. Ações ───────────────────────────────────────────────────────────────────
create table if not exists public.qualidade_acoes (
  id                 uuid primary key default gen_random_uuid(),
  titulo             text not null check (btrim(titulo) <> ''),
  descricao          text,
  tema               text not null default 'outro'
                     check (tema in ('retail_standard', 'kaizen', 'sst', 'ambiente', 'imagem',
                                     'compras', 'formacao', 'indicadores', 'satisfacao', 'outro')),
  origem             text not null default 'pedido_interno'
                     check (origem in ('auditoria_marca', 'auditoria_kaizen', 'pgo', 'pedido_interno', 'pedido_marca', 'outra')),
  local              text,
  marca              text check (marca is null or marca in ('bmw', 'mini', 'motorrad')),
  responsavel        text,                                 -- quem tem de executar
  gestora            text,                                 -- quem acompanha (Qualidade / Melhoria Contínua)
  prazo              date,
  estado             text not null default 'aberta'
                     check (estado in ('aberta', 'em_curso', 'aguarda_terceiros', 'fechada', 'cancelada')),
  prioridade         text not null default 'normal'
                     check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  evidencia_exigida  boolean not null default false,       -- a marca pede prova do fecho
  evidencia_url      text,
  custo              numeric(12, 2) check (custo is null or custo >= 0),
  auditoria_id       uuid references public.qualidade_auditorias (id) on delete set null,
  ocorrencia_id      uuid references public.instalacoes_ocorrencias (id) on delete set null,
  fechada_em         date,
  ultimo_ponto_em    timestamptz not null default now(),   -- último ponto de situação ou mudança de estado
  criada_por         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists qualidade_acoes_estado_idx     on public.qualidade_acoes (estado);
create index if not exists qualidade_acoes_auditoria_idx  on public.qualidade_acoes (auditoria_id);
create index if not exists qualidade_acoes_ocorrencia_idx on public.qualidade_acoes (ocorrencia_id);

-- ── 3. Histórico (pontos de situação e mudanças) ───────────────────────────────
create table if not exists public.qualidade_historico (
  id          uuid primary key default gen_random_uuid(),
  acao_id     uuid not null references public.qualidade_acoes (id) on delete cascade,
  tipo        text not null check (tipo in ('criada', 'estado', 'responsavel', 'prazo', 'nota')),
  de          text,
  para        text,
  texto       text,
  autor       text,
  created_at  timestamptz not null default now()
);
create index if not exists qualidade_historico_acao_idx on public.qualidade_historico (acao_id, created_at);

-- ── 4. Triggers ────────────────────────────────────────────────────────────────
create or replace function public.qualidade_auditorias_before()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.criada_por := lower(auth.jwt() ->> 'email');
  else
    new.criada_por := old.criada_por;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists qualidade_auditorias_before on public.qualidade_auditorias;
create trigger qualidade_auditorias_before
  before insert or update on public.qualidade_auditorias
  for each row execute function public.qualidade_auditorias_before();

create or replace function public.qualidade_acoes_before()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.criada_por := lower(auth.jwt() ->> 'email');
    new.ultimo_ponto_em := now();
  else
    new.criada_por := old.criada_por;
    new.created_at := old.created_at;
    if new.estado is distinct from old.estado then
      new.ultimo_ponto_em := now();
    end if;
  end if;
  new.updated_at := now();
  new.responsavel := nullif(btrim(coalesce(new.responsavel, '')), '');
  new.gestora := nullif(btrim(coalesce(new.gestora, '')), '');
  new.evidencia_url := nullif(btrim(coalesce(new.evidencia_url, '')), '');
  if new.estado = 'fechada' then
    new.fechada_em := coalesce(new.fechada_em, current_date);
  else
    new.fechada_em := null;
  end if;
  return new;
end $$;

drop trigger if exists qualidade_acoes_before on public.qualidade_acoes;
create trigger qualidade_acoes_before
  before insert or update on public.qualidade_acoes
  for each row execute function public.qualidade_acoes_before();

-- Depois de gravar: histórico das mudanças (security definer: ninguém escreve
-- diretamente estes registos).
create or replace function public.qualidade_acoes_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor text := lower(auth.jwt() ->> 'email');
begin
  if tg_op = 'INSERT' then
    insert into public.qualidade_historico (acao_id, tipo, para, autor)
    values (new.id, 'criada', new.estado, actor);
    return new;
  end if;
  if new.estado is distinct from old.estado then
    insert into public.qualidade_historico (acao_id, tipo, de, para, autor)
    values (new.id, 'estado', old.estado, new.estado, actor);
  end if;
  if new.responsavel is distinct from old.responsavel then
    insert into public.qualidade_historico (acao_id, tipo, de, para, autor)
    values (new.id, 'responsavel', old.responsavel, new.responsavel, actor);
  end if;
  if new.prazo is distinct from old.prazo then
    insert into public.qualidade_historico (acao_id, tipo, de, para, autor)
    values (new.id, 'prazo', old.prazo::text, new.prazo::text, actor);
  end if;
  return new;
end $$;

drop trigger if exists qualidade_acoes_log on public.qualidade_acoes;
create trigger qualidade_acoes_log
  after insert or update on public.qualidade_acoes
  for each row execute function public.qualidade_acoes_log();

-- Pontos de situação: o autor vem do token, e a ação fica com a data do último ponto.
create or replace function public.qualidade_historico_before()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.autor := lower(auth.jwt() ->> 'email');
  new.created_at := now();
  new.texto := nullif(btrim(coalesce(new.texto, '')), '');
  if new.texto is null then
    raise exception 'O ponto de situação não pode estar vazio.' using errcode = '22023';
  end if;
  return new;
end $$;

drop trigger if exists qualidade_historico_before on public.qualidade_historico;
create trigger qualidade_historico_before
  before insert on public.qualidade_historico
  for each row when (new.tipo = 'nota')
  execute function public.qualidade_historico_before();

create or replace function public.qualidade_historico_nota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.qualidade_acoes set ultimo_ponto_em = now() where id = new.acao_id;
  return new;
end $$;

drop trigger if exists qualidade_historico_nota on public.qualidade_historico;
create trigger qualidade_historico_nota
  after insert on public.qualidade_historico
  for each row when (new.tipo = 'nota')
  execute function public.qualidade_historico_nota();

-- Instalações → Qualidade: ocorrência resolvida fecha as ações ligadas ainda abertas.
create or replace function public.qualidade_fecha_por_ocorrencia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado = 'resolvida' and old.estado is distinct from 'resolvida' then
    update public.qualidade_acoes
       set estado = 'fechada'
     where ocorrencia_id = new.id
       and estado in ('aberta', 'em_curso', 'aguarda_terceiros');
  end if;
  return new;
end $$;

drop trigger if exists qualidade_fecha_por_ocorrencia on public.instalacoes_ocorrencias;
create trigger qualidade_fecha_por_ocorrencia
  after update of estado on public.instalacoes_ocorrencias
  for each row execute function public.qualidade_fecha_por_ocorrencia();

revoke all on function public.qualidade_auditorias_before() from public, anon, authenticated;
revoke all on function public.qualidade_acoes_before() from public, anon, authenticated;
revoke all on function public.qualidade_acoes_log() from public, anon, authenticated;
revoke all on function public.qualidade_historico_before() from public, anon, authenticated;
revoke all on function public.qualidade_historico_nota() from public, anon, authenticated;
revoke all on function public.qualidade_fecha_por_ocorrencia() from public, anon, authenticated;

-- ── 5. RLS ─────────────────────────────────────────────────────────────────────
alter table public.qualidade_auditorias enable row level security;
alter table public.qualidade_acoes      enable row level security;
alter table public.qualidade_historico  enable row level security;

drop policy if exists qualidade_auditorias_select on public.qualidade_auditorias;
drop policy if exists qualidade_auditorias_insert on public.qualidade_auditorias;
drop policy if exists qualidade_auditorias_update on public.qualidade_auditorias;
drop policy if exists qualidade_auditorias_delete on public.qualidade_auditorias;
drop policy if exists qualidade_acoes_select on public.qualidade_acoes;
drop policy if exists qualidade_acoes_insert on public.qualidade_acoes;
drop policy if exists qualidade_acoes_update on public.qualidade_acoes;
drop policy if exists qualidade_acoes_delete on public.qualidade_acoes;
drop policy if exists qualidade_historico_select on public.qualidade_historico;
drop policy if exists qualidade_historico_insert on public.qualidade_historico;

create policy qualidade_auditorias_select on public.qualidade_auditorias
  for select to authenticated using ((select public.has_access('qualidade')));
create policy qualidade_auditorias_insert on public.qualidade_auditorias
  for insert to authenticated with check ((select public.has_access('qualidade', 'edit')));
create policy qualidade_auditorias_update on public.qualidade_auditorias
  for update to authenticated
  using ((select public.has_access('qualidade', 'edit')))
  with check ((select public.has_access('qualidade', 'edit')));
create policy qualidade_auditorias_delete on public.qualidade_auditorias
  for delete to authenticated using ((select public.is_app_admin()));

create policy qualidade_acoes_select on public.qualidade_acoes
  for select to authenticated using ((select public.has_access('qualidade')));
create policy qualidade_acoes_insert on public.qualidade_acoes
  for insert to authenticated with check ((select public.has_access('qualidade', 'edit')));
create policy qualidade_acoes_update on public.qualidade_acoes
  for update to authenticated
  using ((select public.has_access('qualidade', 'edit')))
  with check ((select public.has_access('qualidade', 'edit')));
create policy qualidade_acoes_delete on public.qualidade_acoes
  for delete to authenticated using ((select public.is_app_admin()));

-- Histórico: lê quem vê o tab; quem edita só acrescenta notas (o resto é do trigger).
create policy qualidade_historico_select on public.qualidade_historico
  for select to authenticated using ((select public.has_access('qualidade')));
create policy qualidade_historico_insert on public.qualidade_historico
  for insert to authenticated
  with check (tipo = 'nota' and (select public.has_access('qualidade', 'edit')));

revoke all on public.qualidade_auditorias from anon;
revoke all on public.qualidade_acoes      from anon;
revoke all on public.qualidade_historico  from anon, authenticated;
grant select, insert, update, delete on public.qualidade_auditorias to authenticated;
grant select, insert, update, delete on public.qualidade_acoes      to authenticated;
grant select, insert on public.qualidade_historico to authenticated;
