-- Demos: preço "pendente de publicação" no site (caetano.pt).
--
-- Objetivo: evitar que o preço anunciado no site fique diferente do preço da plataforma.
-- Sempre que o preço final de um demo (inputs.pvp_desc, o "PVP Final") muda, a viatura fica
-- PENDENTE até alguém confirmar que o site foi atualizado. Passadas 24 h sem confirmação,
-- os administradores recebem um aviso com link para a viatura.
--
--  * demos_publicacao_site guarda, por chassis, o preço atual (`preco`) e o último preço
--    confirmado no site (`preco_site`). Pendente = os dois são diferentes (coluna gerada).
--    Voltar ao preço já publicado antes de confirmar limpa a pendência sozinho.
--  * O registo é feito por trigger na tabela viaturas: apanha a janela de preços
--    (demos_gravar_precos), viaturas novas e a sincronização da Sales Force, que partilha a
--    tabela. Viatura nova com preço = pendente (ainda não está no site).
--  * Demo = a regra do tab Demos: estado_negocio diferente de 'VU' e sem BMW Motorrad.
--  * Situação inicial: os demos que já existem ficam como publicados ao preço atual (assume-se
--    que o site hoje está certo); só as mudanças daqui em diante geram pendências.
--  * Confirmar: demos_confirmar_publicacao(chassis) — administrador ou 'demos:precos' (edit)
--    nas viaturas do seu local, as mesmas pessoas que gerem os preços.
--  * Ler: quem tem o tab Demos, nas viaturas que vê (viatura_do_meu_local, como demo_capas).
--  * Aviso: demos_avisos_publicacao() corre de hora a hora (pg_cron); um aviso por pendência.

create table if not exists public.demos_publicacao_site (
  chassis text not null,
  preco numeric not null,
  preco_site numeric,
  pendente boolean generated always as (preco_site is distinct from preco) stored,
  alterado_em timestamptz not null default now(),
  alterado_por text,
  confirmado_em timestamptz,
  confirmado_por text,
  aviso_id uuid,
  constraint demos_publicacao_site_pkey primary key (chassis)
);
create index if not exists demos_publicacao_site_pendente_idx
  on public.demos_publicacao_site (alterado_em) where pendente;

alter table public.demos_publicacao_site enable row level security;
revoke insert, update, delete on public.demos_publicacao_site from anon, authenticated;
drop policy if exists demos_publicacao_site_ler on public.demos_publicacao_site;
create policy demos_publicacao_site_ler on public.demos_publicacao_site
  for select to authenticated using (
    (select public.is_app_admin())
    or ((select public.has_access('demos')) and public.viatura_do_meu_local(chassis))
  );

-- Preço final (PVP Final) de uma linha de viaturas; `inputs` pode vir como objeto ou texto JSON.
create or replace function public.demos_preco_final(p_inputs jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select nullif(
    case jsonb_typeof(i -> 'pvp_desc') when 'number' then (i ->> 'pvp_desc')::numeric else null end,
    0)
  from (select case jsonb_typeof(p_inputs)
                 when 'object' then p_inputs
                 when 'string' then (p_inputs #>> '{}')::jsonb
                 else '{}'::jsonb end as i) s;
$$;

create or replace function public.demos_e_demo(p_estado text, p_marca text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_estado, '') <> 'VU' and coalesce(lower(p_marca), '') not like '%motorrad%';
$$;

create or replace function public.demos_publicacao_registar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p numeric := public.demos_preco_final(new.inputs);
begin
  if p is null or not public.demos_e_demo(new.estado_negocio, new.marca) then
    return null;
  end if;
  insert into public.demos_publicacao_site as d (chassis, preco, alterado_em, alterado_por)
  values (new.chassis, p, now(), coalesce(nullif(auth.jwt() ->> 'email', ''), 'Sincronização'))
  on conflict (chassis) do update
    set preco = excluded.preco,
        alterado_em = excluded.alterado_em,
        alterado_por = excluded.alterado_por,
        aviso_id = null
    where d.preco is distinct from excluded.preco;
  return null;
end;
$$;

drop trigger if exists demos_publicacao_site_trg on public.viaturas;
create trigger demos_publicacao_site_trg
  after insert or update of inputs, estado_negocio, marca on public.viaturas
  for each row execute function public.demos_publicacao_registar();

-- Situação inicial: o que já existe conta como publicado ao preço atual.
insert into public.demos_publicacao_site (chassis, preco, preco_site, alterado_por, confirmado_em, confirmado_por)
select v.chassis, public.demos_preco_final(v.inputs), public.demos_preco_final(v.inputs),
       'Situação inicial', now(), 'Situação inicial'
from public.viaturas v
where public.demos_preco_final(v.inputs) is not null
  and public.demos_e_demo(v.estado_negocio, v.marca)
on conflict (chassis) do nothing;

-- Confirmar que o preço atual está publicado no site.
create or replace function public.demos_confirmar_publicacao(p_chassis text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v public.viaturas;
  d public.demos_publicacao_site;
begin
  select * into v from public.viaturas where chassis = p_chassis;
  if not found then
    raise exception 'Viatura não encontrada.' using errcode = 'P0002';
  end if;
  if not ((select public.is_app_admin())
          or ((select public.has_access('demos:precos', 'edit')) and public.viaturas_local_ok(v.local))) then
    raise exception 'Sem permissão para confirmar a publicação desta viatura.' using errcode = '42501';
  end if;
  update public.demos_publicacao_site
     set preco_site = preco, confirmado_em = now(),
         confirmado_por = coalesce(nullif(auth.jwt() ->> 'email', ''), 'desconhecido')
   where chassis = p_chassis
  returning * into d;
  if not found then
    raise exception 'Esta viatura não tem preço por publicar.' using errcode = 'P0002';
  end if;
  return jsonb_build_object('chassis', d.chassis, 'preco_site', d.preco_site,
                            'confirmado_em', d.confirmado_em, 'confirmado_por', d.confirmado_por);
end;
$$;

revoke all on function public.demos_confirmar_publicacao(text) from public, anon;
grant execute on function public.demos_confirmar_publicacao(text) to authenticated;
revoke all on function public.demos_publicacao_registar() from public, anon, authenticated;

-- Aviso aos administradores: pendências com mais de 24 h, uma notificação por pendência.
create or replace function public.demos_avisos_publicacao(p_agora timestamptz default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  agora constant timestamptz := coalesce(p_agora, now());
  r record;
  nid uuid;
  n integer := 0;
begin
  for r in
    select d.chassis, d.preco, d.preco_site, d.alterado_em, d.alterado_por,
           v.matricula, v.modelo, v.versao
    from public.demos_publicacao_site d
    join public.viaturas v on v.chassis = d.chassis
    where d.pendente and d.aviso_id is null
      and d.alterado_em <= agora - interval '24 hours'
      and public.demos_e_demo(v.estado_negocio, v.marca)
    order by d.alterado_em, d.chassis
  loop
    insert into public.notifications (title, body, audience, link, created_by_nome)
    values (
      'Demos · preço por publicar no site',
      format('%s%s — %s · %s há %s h (por %s) e ainda não foi confirmado no site. Atualizar o anúncio e confirmar.',
             coalesce(nullif(trim(r.modelo), ''), 'Viatura'),
             case when nullif(trim(r.versao), '') is not null then ' ' || trim(r.versao) else '' end,
             coalesce(nullif(trim(r.matricula), ''), 'chassis ' || r.chassis),
             case when r.preco_site is null
                  then format('preço %s €', replace(to_char(r.preco, 'FM999,999,990'), ',', '.'))
                  else format('preço mudou de %s € para %s €', replace(to_char(r.preco_site, 'FM999,999,990'), ',', '.'),
                              replace(to_char(r.preco, 'FM999,999,990'), ',', '.')) end,
             floor(extract(epoch from (agora - r.alterado_em)) / 3600)::int,
             coalesce(r.alterado_por, '—')),
      '@admin',
      public.demos_link(r.chassis),
      'Aviso automático'
    )
    returning id into nid;
    update public.demos_publicacao_site set aviso_id = nid where chassis = r.chassis;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.demos_avisos_publicacao(timestamptz) from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'demos-avisos-publicacao') then
      perform cron.unschedule('demos-avisos-publicacao');
    end if;
    perform cron.schedule('demos-avisos-publicacao', '17 * * * *',
                          'select public.demos_avisos_publicacao()');
  else
    raise notice 'pg_cron indisponível: demos_avisos_publicacao() não fica agendada.';
  end if;
end;
$do$;
