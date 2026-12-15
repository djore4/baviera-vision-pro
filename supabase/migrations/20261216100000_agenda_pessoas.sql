-- Agenda de demos: lista explícita das pessoas que andam de demo.
--
-- Até aqui a agenda deduzia a equipa (app_users.equipa ou negocio/marca), o que punha gente que não
-- anda de demo a aparecer como "sem carro". Agora é uma lista mantida à mão, só pelo administrador
-- (menu "Pessoas da agenda" no tab Agenda). É ela que define:
--   - quem conta para "sem carro" no painel de agora e as linhas da vista por pessoa;
--   - quem se pode escolher como responsável de uma reserva.
-- Começa vazia: enquanto estiver vazia, a app usa os utilizadores do local como responsáveis.
-- Leitura com 'view' no tab Agenda; escrita só administradores (is_app_admin). Idempotente.

create table if not exists public.agenda_pessoas (
  email      text primary key,
  nome       text not null,
  created_by text,
  created_at timestamptz not null default now(),
  constraint agenda_pessoas_email check (email = lower(btrim(email)) and email <> ''),
  constraint agenda_pessoas_nome check (btrim(nome) <> '')
);

create or replace function public.agenda_pessoas_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(btrim(coalesce(new.email, '')));
  new.nome := btrim(coalesce(new.nome, ''));
  if new.email = '' then raise exception 'Indica o email.' using errcode = '22023'; end if;
  if new.nome = '' then raise exception 'Indica o nome.' using errcode = '22023'; end if;
  if tg_op = 'INSERT' then
    new.created_by := lower(coalesce(auth.jwt() ->> 'email', ''));
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
revoke all on function public.agenda_pessoas_before() from public, anon, authenticated;

drop trigger if exists agenda_pessoas_before on public.agenda_pessoas;
create trigger agenda_pessoas_before before insert or update on public.agenda_pessoas
  for each row execute function public.agenda_pessoas_before();

alter table public.agenda_pessoas enable row level security;
drop policy if exists agenda_pessoas_select on public.agenda_pessoas;
drop policy if exists agenda_pessoas_write on public.agenda_pessoas;
create policy agenda_pessoas_select on public.agenda_pessoas for select to authenticated
  using ((select public.has_access('agenda', 'view')) or (select public.is_app_admin()));
create policy agenda_pessoas_write on public.agenda_pessoas for all to authenticated
  using ((select public.is_app_admin()))
  with check ((select public.is_app_admin()));
revoke all on public.agenda_pessoas from anon;
grant select, insert, update, delete on public.agenda_pessoas to authenticated;
