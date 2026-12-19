-- Diário: lembretes pessoais agendados.
--
--  * Cada utilizador cria os seus lembretes (texto + data/hora) e só vê os seus.
--  * À hora marcada, o pg_cron (a cada minuto) cria uma notificação dirigida a essa
--    pessoa (recipient_email): aparece no sino e, com a app aberta e as notificações
--    ativas, como notificação do sistema.
--  * A edge function prospec-push envia também o lembrete por Web Push aos
--    dispositivos subscritos dessa pessoa (chega com a app fechada).
-- Idempotente.

create table if not exists public.lembretes (
  id uuid primary key default gen_random_uuid(),
  user_email text not null default lower((select auth.jwt() ->> 'email')),
  texto text not null check (char_length(btrim(texto)) between 1 and 300),
  quando timestamptz not null,
  disparado_em timestamptz,
  push_em timestamptz,
  notification_id uuid references public.notifications(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists lembretes_pendentes_idx on public.lembretes (quando) where disparado_em is null;
create index if not exists lembretes_email_idx on public.lembretes (lower(user_email));

-- Cada um só vê, cria, altera e apaga os seus.
alter table public.lembretes enable row level security;
drop policy if exists lembretes_select on public.lembretes;
drop policy if exists lembretes_insert on public.lembretes;
drop policy if exists lembretes_update on public.lembretes;
drop policy if exists lembretes_delete on public.lembretes;
create policy lembretes_select on public.lembretes for select to authenticated
  using ((select public.is_platform_user()) and lower(user_email) = lower((select auth.jwt() ->> 'email')));
create policy lembretes_insert on public.lembretes for insert to authenticated
  with check ((select public.is_platform_user()) and lower(user_email) = lower((select auth.jwt() ->> 'email'))
              and disparado_em is null and push_em is null and notification_id is null);
create policy lembretes_update on public.lembretes for update to authenticated
  using ((select public.is_platform_user()) and lower(user_email) = lower((select auth.jwt() ->> 'email')))
  with check (lower(user_email) = lower((select auth.jwt() ->> 'email')));
create policy lembretes_delete on public.lembretes for delete to authenticated
  using ((select public.is_platform_user()) and lower(user_email) = lower((select auth.jwt() ->> 'email')));

grant select, insert, update, delete on public.lembretes to authenticated;

-- Dispara os lembretes vencidos: uma notificação para cada um, dirigida ao dono.
create or replace function public.lembretes_disparar()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  nid uuid;
  n integer := 0;
begin
  for r in
    select id, user_email, texto, quando
      from public.lembretes
     where disparado_em is null and quando <= now()
     order by quando
     limit 500
     for update skip locked
  loop
    insert into public.notifications (title, body, audience, recipient_email, link, created_by_nome)
    values ('⏰ Lembrete', r.texto, 'all', lower(r.user_email), '/painel', 'Lembrete')
    returning id into nid;

    update public.lembretes set disparado_em = now(), notification_id = nid where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Só o agendador (postgres) a corre.
revoke all on function public.lembretes_disparar() from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'lembretes-disparar') then
      perform cron.unschedule('lembretes-disparar');
    end if;
    perform cron.schedule('lembretes-disparar', '* * * * *', 'select public.lembretes_disparar()');
  else
    raise notice 'pg_cron indisponível: lembretes_disparar() não fica agendada.';
  end if;
end;
$do$;
