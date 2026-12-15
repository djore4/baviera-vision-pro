-- Demos de Aveiro: aviso de revisão de preço aos administradores a cada 30 dias de idade.
--
-- Idade = dias desde a data de matrícula (a mesma "Idade" do tab Demos). Marcos: 30, 60, 90,
-- 120, 150 e 180 dias — no máximo seis avisos por viatura. Cada marco atingido gera UMA
-- notificação '@admin' com link para a viatura (/demos?chassis=…), que abre o editor de preços.
--
--  * Demo = a regra do tab Demos: estado_negocio diferente de 'VU' e sem BMW Motorrad.
--  * Aveiro = `local` contém 'Aveiro'.
--  * demos_avisos_preco regista (chassis, marco) já avisados: a função é idempotente e pode
--    correr as vezes que for preciso. Só se avisa o marco ATUAL de cada viatura: uma viatura
--    que chega aos 95 dias sem ter sido avisada recebe o aviso dos 90 e não os de 30 e 60.
--    Acima dos 180 dias fica o marco 180 (um único aviso, nunca mais).
--  * Corre todos os dias às 07:05 UTC pelo pg_cron (instalado no projeto). Onde o pg_cron
--    não existe (Postgres de testes), o agendamento é ignorado.

create table if not exists public.demos_avisos_preco (
  chassis text not null,
  marco integer not null check (marco in (30, 60, 90, 120, 150, 180)),
  idade_dias integer not null,
  notification_id uuid,
  avisado_em timestamptz not null default now(),
  constraint demos_avisos_preco_pkey primary key (chassis, marco)
);
alter table public.demos_avisos_preco enable row level security;
drop policy if exists demos_avisos_preco_admin on public.demos_avisos_preco;
create policy demos_avisos_preco_admin on public.demos_avisos_preco
  for select to authenticated using ((select public.is_app_admin()));

create or replace function public.demos_link(p_chassis text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '/demos?chassis=' || public.url_encode(p_chassis);
$$;

-- Cria os avisos em falta; devolve quantos criou.
create or replace function public.demos_avisos_revisao_preco(p_hoje date default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  hoje constant date := coalesce(p_hoje, (now() at time zone 'Europe/Lisbon')::date);
  r record;
  nid uuid;
  n integer := 0;
begin
  for r in
    select v.chassis, v.matricula, v.modelo, v.versao, v.reserva_expira,
           (hoje - v.data_matricula) as idade,
           least(((hoje - v.data_matricula) / 30) * 30, 180) as marco
    from public.viaturas v
    where v.data_matricula is not null
      and coalesce(v.local ? 'Aveiro', false)
      and coalesce(v.estado_negocio, '') <> 'VU'
      and coalesce(lower(v.marca), '') not like '%motorrad%'
      and (hoje - v.data_matricula) >= 30
    order by v.data_matricula, v.chassis
  loop
    insert into public.demos_avisos_preco (chassis, marco, idade_dias)
    values (r.chassis, r.marco, r.idade)
    on conflict (chassis, marco) do nothing;
    if not found then
      continue;   -- este marco já foi avisado
    end if;

    insert into public.notifications (title, body, audience, link, created_by_nome)
    values (
      format('Demos Aveiro · revisão de preço (%s dias)', r.marco),
      format('%s%s — %s · %s dias desde a matrícula (marco %s de 6).%s Rever o preço.',
             coalesce(nullif(trim(r.modelo), ''), 'Viatura'),
             case when nullif(trim(r.versao), '') is not null then ' ' || trim(r.versao) else '' end,
             coalesce(nullif(trim(r.matricula), ''), 'chassis ' || r.chassis),
             r.idade,
             r.marco / 30,
             case when r.reserva_expira > now() then ' Está reservada.' else '' end),
      '@admin',
      public.demos_link(r.chassis),
      'Aviso automático'
    )
    returning id into nid;

    update public.demos_avisos_preco set notification_id = nid
    where chassis = r.chassis and marco = r.marco;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Só o agendador (postgres) a corre.
revoke all on function public.demos_avisos_revisao_preco(date) from public, anon, authenticated;

-- Agendamento diário (07:05 UTC ≈ 07:05/08:05 em Lisboa).
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'demos-avisos-revisao-preco') then
      perform cron.unschedule('demos-avisos-revisao-preco');
    end if;
    perform cron.schedule('demos-avisos-revisao-preco', '5 7 * * *',
                          'select public.demos_avisos_revisao_preco()');
  else
    raise notice 'pg_cron indisponível: demos_avisos_revisao_preco() não fica agendada.';
  end if;
end;
$do$;
