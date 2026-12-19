-- Agenda de demos: reservas sem data de fim.
--
-- Nem sempre se sabe quando um empréstimo/utilização acaba. `fim` passa a ser opcional:
--   - uma reserva sem fim ocupa a viatura desde o início até à reserva seguinte da mesma viatura
--     (ou indefinidamente, se não houver nenhuma). Marcar a viatura para mais tarde é possível e
--     equivale a dizer a quem a tem que a devolva até lá;
--   - a vista `agenda_demos_v` expõe esse fim efetivo (`fim_efetivo`, null = sem limite) para a app
--     desenhar e filtrar sem ter de conhecer as reservas fora da janela.
--
-- Regra de sobreposição (trigger agenda_demos_before), com fim null = infinito:
--   dois períodos que se cruzam conflituam, exceto quando um deles não tem fim e o outro começa
--   depois dele (aí o sem fim é cortado pelo seguinte). Dois sem fim a começar no mesmo instante
--   conflituam.
-- A troca entre colegas (agenda_passar) mantém o fim original, também quando não há.
-- Idempotente.

alter table public.agenda_demos alter column fim drop not null;
alter table public.agenda_demos drop constraint if exists agenda_demos_periodo;
alter table public.agenda_demos add constraint agenda_demos_periodo check (fim is null or fim > inicio);

create or replace function public.agenda_demos_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu text := lower(coalesce(auth.jwt() ->> 'email', ''));
  outra public.agenda_demos;
begin
  new.chassis := btrim(coalesce(new.chassis, ''));
  new.responsavel_nome := btrim(coalesce(new.responsavel_nome, ''));
  new.responsavel_email := nullif(lower(btrim(coalesce(new.responsavel_email, ''))), '');
  new.cliente_nome := nullif(btrim(coalesce(new.cliente_nome, '')), '');
  new.notas := nullif(btrim(coalesce(new.notas, '')), '');

  if new.chassis = '' then raise exception 'Escolhe a viatura.' using errcode = '22023'; end if;
  if new.responsavel_nome = '' then raise exception 'Indica o responsável.' using errcode = '22023'; end if;
  if new.inicio is null then raise exception 'Indica o início.' using errcode = '22023'; end if;
  if new.fim is not null and new.fim <= new.inicio then
    raise exception 'O fim tem de ser depois do início.' using errcode = '22023';
  end if;
  if new.fim is not null and new.fim - new.inicio > interval '90 days' then
    raise exception 'Uma reserva não pode passar de 90 dias.' using errcode = '22023';
  end if;
  if new.tipo = 'cliente' and new.cliente_nome is null then
    raise exception 'Indica o nome do cliente.' using errcode = '22023';
  end if;
  if new.tipo = 'interno' then new.cliente_nome := null; end if;

  if (tg_op = 'INSERT' or new.chassis is distinct from old.chassis)
     and not exists (select 1 from public.viaturas v where v.chassis = new.chassis) then
    raise exception 'Viatura não encontrada.' using errcode = 'P0002';
  end if;

  -- Sem sobreposições na mesma viatura (serializa por chassis para não haver corridas).
  -- Fim null = sem limite; uma reserva sem fim é cortada pela que começar depois dela.
  perform pg_advisory_xact_lock(hashtext('agenda_demos:' || new.chassis));
  select * into outra from public.agenda_demos a
   where a.chassis = new.chassis and a.id <> new.id
     and tstzrange(a.inicio, a.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
     and not (a.fim is null and new.inicio > a.inicio)
     and not (new.fim is null and a.inicio > new.inicio)
   order by a.inicio limit 1;
  if found then
    raise exception 'Viatura já ocupada de % a % (%).',
      to_char(outra.inicio at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'),
      coalesce(to_char(outra.fim at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'), 'sem data de fim'),
      outra.responsavel_nome
      using errcode = '23P01';
  end if;

  new.updated_by := eu;
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := eu;
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
revoke all on function public.agenda_demos_before() from public, anon, authenticated;

-- Reservas com o fim efetivo: o fim marcado ou, sem ele, o início da reserva seguinte da mesma
-- viatura (null = sem limite). security_invoker: aplica-se o RLS da agenda_demos a quem consulta.
create or replace view public.agenda_demos_v
with (security_invoker = true) as
select a.*,
       coalesce(a.fim, (select min(b.inicio) from public.agenda_demos b
                         where b.chassis = a.chassis and b.inicio > a.inicio)) as fim_efetivo
  from public.agenda_demos a;
revoke all on public.agenda_demos_v from public, anon, authenticated;
grant select on public.agenda_demos_v to authenticated;

-- Troca: com fim original ou sem ele (a do colega fica também sem fim).
create or replace function public.agenda_passar(
  p_id uuid,
  p_momento timestamptz,
  p_nome text,
  p_email text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.agenda_demos;
  novo uuid;
  mesmo boolean;
begin
  if not (select public.has_access('agenda', 'edit')) then
    raise exception 'Sem permissão para alterar a agenda.' using errcode = '42501';
  end if;
  select * into r from public.agenda_demos a where a.id = p_id for update;
  if not found then raise exception 'Reserva não encontrada.' using errcode = 'P0002'; end if;
  if p_momento is null or p_momento <= r.inicio or (r.fim is not null and p_momento >= r.fim) then
    raise exception 'A troca tem de ser entre % e %.',
      to_char(r.inicio at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'),
      coalesce(to_char(r.fim at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'), 'a devolução')
      using errcode = '22023';
  end if;
  mesmo := case when lower(btrim(coalesce(p_email, ''))) <> ''
                then lower(btrim(p_email)) = coalesce(r.responsavel_email, '')
                else btrim(coalesce(p_nome, '')) = r.responsavel_nome end;
  if mesmo then
    raise exception 'A viatura já está com %.', r.responsavel_nome using errcode = '22023';
  end if;

  update public.agenda_demos set fim = p_momento where id = r.id;
  insert into public.agenda_demos (chassis, inicio, fim, tipo, responsavel_nome, responsavel_email)
    values (r.chassis, p_momento, r.fim, 'interno', p_nome, p_email)
    returning id into novo;
  return novo;
end;
$$;
revoke all on function public.agenda_passar(uuid, timestamptz, text, text) from public, anon;
grant execute on function public.agenda_passar(uuid, timestamptz, text, text) to authenticated;
