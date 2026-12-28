-- Atribuição quinzenal de viaturas à equipa (tab Demos → Atribuição), só para administradores.
--
-- O administrador distribui as demos de Aveiro pelas pessoas a quem tem de fornecer viatura. A app
-- propõe a distribuição (rotação equilibrada, src/lib/atribuicao.ts); aqui guarda-se:
--   atribuicao_pessoas   quem recebe viatura (não precisa de ter conta na plataforma);
--   atribuicao_regras    viaturas que ficam de fora por modelo, tipologia ou valor;
--   atribuicao_viaturas  exceções por viatura, que prevalecem sobre as regras;
--   atribuicao_rondas    cada quinzena (sem períodos sobrepostos);
--   atribuicao_linhas    quem ficou com o quê. chassis null = ficou sem viatura. Matrícula, descrição
--                        e valor ficam cristalizados: as vendidas saem de `viaturas`.
--
-- Nada disto passa para a Agenda nem para `historico` (que outros perfis leem): é informação só do
-- administrador. Todas as tabelas: leitura e escrita apenas com is_app_admin(). Idempotente.

create table if not exists public.atribuicao_pessoas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (btrim(nome) <> ''),
  email      text,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists atribuicao_pessoas_nome on public.atribuicao_pessoas (lower(btrim(nome)));

create table if not exists public.atribuicao_regras (
  id         uuid primary key default gen_random_uuid(),
  tipo       text not null check (tipo in ('modelo', 'tipologia', 'valor_max')),
  valor      text not null check (btrim(valor) <> ''),
  created_at timestamptz not null default now(),
  constraint atribuicao_regras_valor_max check (tipo <> 'valor_max' or valor ~ '^[0-9]+$')
);
create unique index if not exists atribuicao_regras_unica on public.atribuicao_regras (tipo, lower(btrim(valor)));

create table if not exists public.atribuicao_viaturas (
  chassis    text primary key,
  estado     text not null check (estado in ('dentro', 'fora')),
  updated_at timestamptz not null default now()
);

create table if not exists public.atribuicao_rondas (
  id         uuid primary key default gen_random_uuid(),
  inicio     date not null,
  fim        date not null,
  notas      text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint atribuicao_rondas_periodo check (fim >= inicio),
  constraint atribuicao_rondas_sem_sobreposicao exclude using gist (daterange(inicio, fim, '[]') with &&)
);

create table if not exists public.atribuicao_linhas (
  id          uuid primary key default gen_random_uuid(),
  ronda_id    uuid not null references public.atribuicao_rondas (id) on delete cascade,
  pessoa_id   uuid not null references public.atribuicao_pessoas (id) on delete restrict,
  chassis     text,
  matricula   text,
  descricao   text,
  valor       numeric not null default 0 check (valor >= 0),
  manual      boolean not null default false,
  constraint atribuicao_linhas_pessoa unique (ronda_id, pessoa_id),
  constraint atribuicao_linhas_viatura unique (ronda_id, chassis)
);
create index if not exists atribuicao_linhas_pessoa_idx on public.atribuicao_linhas (pessoa_id);

do $$
declare t text;
begin
  foreach t in array array['atribuicao_pessoas', 'atribuicao_regras', 'atribuicao_viaturas',
                           'atribuicao_rondas', 'atribuicao_linhas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_app_admin())) with check ((select public.is_app_admin()))', t || '_admin', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Grava uma quinzena e as suas linhas numa só transação (p_id null = nova; senão substitui).
create or replace function public.atribuicao_guardar(
  p_id uuid, p_inicio date, p_fim date, p_notas text, p_linhas jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid := p_id;
begin
  if not (select public.is_app_admin()) then
    raise exception 'Só o administrador atribui viaturas.' using errcode = '42501';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A atribuição não tem pessoas.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.atribuicao_rondas (inicio, fim, notas, created_by)
      values (p_inicio, p_fim, nullif(btrim(p_notas), ''), lower(coalesce(auth.jwt() ->> 'email', '')))
      returning id into v_id;
  else
    update public.atribuicao_rondas
       set inicio = p_inicio, fim = p_fim, notas = nullif(btrim(p_notas), ''), updated_at = now()
     where id = v_id;
    if not found then raise exception 'Quinzena não encontrada.' using errcode = 'P0002'; end if;
    delete from public.atribuicao_linhas where ronda_id = v_id;
  end if;
  insert into public.atribuicao_linhas (ronda_id, pessoa_id, chassis, matricula, descricao, valor, manual)
    select v_id, l.pessoa_id, nullif(btrim(l.chassis), ''), l.matricula, l.descricao,
           case when nullif(btrim(l.chassis), '') is null then 0 else coalesce(l.valor, 0) end,
           coalesce(l.manual, false)
      from jsonb_to_recordset(p_linhas)
        as l(pessoa_id uuid, chassis text, matricula text, descricao text, valor numeric, manual boolean);
  return v_id;
end;
$$;
revoke all on function public.atribuicao_guardar(uuid, date, date, text, jsonb) from public, anon;
grant execute on function public.atribuicao_guardar(uuid, date, date, text, jsonb) to authenticated;

-- Ponto de partida (só com as tabelas vazias): as pessoas da agenda, sem nomes repetidos, e as
-- exclusões pedidas (Série 7 e M). Gere-se tudo no menu.
insert into public.atribuicao_pessoas (nome, email)
  select distinct on (lower(btrim(p.nome))) btrim(p.nome), p.email
    from public.agenda_pessoas p
   where not exists (select 1 from public.atribuicao_pessoas)
   order by lower(btrim(p.nome)), p.created_at;
insert into public.atribuicao_regras (tipo, valor)
  select r.tipo, r.valor from (values ('modelo', 'Série 7'), ('tipologia', 'M')) r(tipo, valor)
   where not exists (select 1 from public.atribuicao_regras);
