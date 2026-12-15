-- Sincronização de matrículas agendada (pg_cron → edge function sync-matriculas).
--
-- · O cron autentica-se com um segredo guardado no Vault ('sync_matriculas_cron'), enviado no
--   cabeçalho x-cron-secret; a função valida-o pela RPC abaixo (só service role).
-- · Cada execução agendada fica em sync_matriculas_runs (incluindo falhas), para não voltar a
--   haver sincronizações paradas sem ninguém dar por isso.
-- · Dias úteis às 09:30 e 17:30 UTC (o email diário "Matriculas - Aveiro" chega ~08:45).

create table if not exists public.sync_matriculas_runs (
  id bigint generated always as identity primary key,
  executado_em timestamptz not null default now(),
  erro text,
  resultado jsonb not null default '{}'::jsonb
);
alter table public.sync_matriculas_runs enable row level security;

drop policy if exists sync_matriculas_runs_admin_read on public.sync_matriculas_runs;
create policy sync_matriculas_runs_admin_read on public.sync_matriculas_runs
  for select to authenticated using (public.is_app_admin());

-- Segredo partilhado entre o cron e a função (gerado aqui, nunca sai da base).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'sync_matriculas_cron') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sync_matriculas_cron',
      'Autentica o pg_cron na edge function sync-matriculas');
  end if;
end $$;

create or replace function public.sync_matriculas_cron_ok(p_segredo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(p_segredo) > 0 and p_segredo = (
    select decrypted_secret from vault.decrypted_secrets where name = 'sync_matriculas_cron'
  ), false);
$$;
revoke all on function public.sync_matriculas_cron_ok(text) from public, anon, authenticated;
grant execute on function public.sync_matriculas_cron_ok(text) to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'sync-matriculas-diario';
select cron.schedule('sync-matriculas-diario', '30 9,17 * * 1-5', $cron$
  select net.http_post(
    url := 'https://yifxgiwmibjaornighvt.supabase.co/functions/v1/sync-matriculas',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_matriculas_cron')
    ),
    body := '{"dias": 7}'::jsonb,
    timeout_milliseconds := 120000
  );
$cron$);
