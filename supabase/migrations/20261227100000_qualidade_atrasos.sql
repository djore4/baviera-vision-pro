-- Qualidade: aviso de ações atrasadas (pedido do João, 20/12/2026).
--
--  * Uma ação ativa (aberta, em curso, aguarda terceiros) com prazo ultrapassado gera uma
--    notificação para cada administrador e para cada utilizador com o perfil "Qualidade".
--  * Cada ação avisa uma vez por prazo: se o prazo mudar, volta a poder avisar quando o novo
--    prazo passar. O pg_cron corre todos os dias às 08:00 (hora de Lisboa no inverno).
-- Idempotente.

alter table public.qualidade_acoes add column if not exists atraso_notificado_em date;

-- Prazo novo → o aviso de atraso volta a estar por dar.
create or replace function public.qualidade_acoes_prazo_reset()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.prazo is distinct from old.prazo then
    new.atraso_notificado_em := null;
  end if;
  return new;
end;
$$;

drop trigger if exists qualidade_acoes_prazo_reset on public.qualidade_acoes;
create trigger qualidade_acoes_prazo_reset
  before update of prazo on public.qualidade_acoes
  for each row execute function public.qualidade_acoes_prazo_reset();

-- Destinatários: administradores (platform_admins e perfis is_admin) e o perfil "Qualidade".
create or replace function public.qualidade_notificar_atrasos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  a record;
  n integer := 0;
begin
  for a in
    select id, titulo, prazo, responsavel
      from public.qualidade_acoes
     where estado in ('aberta', 'em_curso', 'aguarda_terceiros')
       and prazo is not null and prazo < hoje
       and atraso_notificado_em is null
     order by prazo
     for update skip locked
  loop
    insert into public.notifications (title, body, audience, recipient_email, link, created_by_nome)
    select '⚠️ Ação da Qualidade atrasada',
           a.titulo || ' · prazo ' || to_char(a.prazo, 'DD/MM/YYYY') || ' · ' || coalesce(a.responsavel, 'sem responsável'),
           'all', d.email, '/qualidade', 'Qualidade'
      from (
        select lower(p.email) as email from public.platform_admins p
        union
        select lower(u.email) from public.app_users u
          join public.app_roles r on r.name = u.perfil
         where u.email is not null and (r.is_admin or r.name = 'Qualidade')
      ) d;

    update public.qualidade_acoes set atraso_notificado_em = hoje where id = a.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.qualidade_acoes_prazo_reset() from public, anon, authenticated;
revoke all on function public.qualidade_notificar_atrasos() from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'qualidade-atrasos') then
      perform cron.unschedule('qualidade-atrasos');
    end if;
    perform cron.schedule('qualidade-atrasos', '0 8 * * *', 'select public.qualidade_notificar_atrasos()');
  else
    raise notice 'pg_cron indisponível: qualidade_notificar_atrasos() não fica agendada.';
  end if;
end;
$do$;
