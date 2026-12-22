-- Demos: anúncio de cada viatura em caetano.pt (link, fotos e preço anunciado).
--
--  * demos_anuncios: uma linha por chassis já procurado; url null = sem anúncio no site.
--  * Só a edge function sync-anuncios escreve (service role). Lê quem tem o tab Demos, nas
--    viaturas que vê (como demo_capas).
--  * Agendamento: select public.sync_anuncios_agendar('https://<ref>.supabase.co') — corre uma
--    vez por projeto (o endereço muda de cliente para cliente). O pg_cron autentica-se com um
--    segredo gerado aqui e guardado no Vault; nunca sai da base de dados.

create table if not exists public.demos_anuncios (
  chassis text primary key,
  vin text,
  url text,
  fotos jsonb not null default '[]'::jsonb,
  miniatura text,
  preco numeric,
  matricula_site text,
  encontrado_por text check (encontrado_por in ('matricula', 'chassis')),
  verificado_em timestamptz not null default now()
);

alter table public.demos_anuncios enable row level security;
revoke all on public.demos_anuncios from anon;
revoke insert, update, delete, truncate on public.demos_anuncios from authenticated;
grant select on public.demos_anuncios to authenticated;
drop policy if exists demos_anuncios_ler on public.demos_anuncios;
create policy demos_anuncios_ler on public.demos_anuncios
  for select to authenticated using (
    (select public.is_app_admin())
    or ((select public.has_access('demos')) and public.viatura_do_meu_local(chassis))
  );

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'supabase_vault') then
    if not exists (select 1 from vault.secrets where name = 'sync_anuncios_cron') then
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sync_anuncios_cron',
                                  'Autentica o pg_cron na edge function sync-anuncios');
    end if;
  else
    raise notice 'Vault indisponível: sync-anuncios não fica agendável.';
  end if;
end;
$do$;

create or replace function public.sync_anuncios_cron_ok(p_segredo text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return coalesce(length(p_segredo) > 0 and p_segredo = (
    select decrypted_secret from vault.decrypted_secrets where name = 'sync_anuncios_cron'), false);
end;
$$;
revoke all on function public.sync_anuncios_cron_ok(text) from public, anon, authenticated;
grant execute on function public.sync_anuncios_cron_ok(text) to service_role;

-- Duas vezes por dia, todos os dias (o site é atualizado de madrugada). Horas em UTC.
create or replace function public.sync_anuncios_agendar(p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_url !~ '^https://[a-z0-9.-]+$' then
    raise exception 'Endereço do projeto inválido.' using errcode = '22023';
  end if;
  perform cron.schedule('sync-anuncios', '40 6,13 * * *', format($cron$
    select net.http_post(
      url := %L,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_anuncios_cron')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $cron$, p_url || '/functions/v1/sync-anuncios'));
end;
$$;
revoke all on function public.sync_anuncios_agendar(text) from public, anon, authenticated;
