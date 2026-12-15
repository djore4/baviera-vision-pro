-- Agenda de demos: troca de viatura entre colegas e devolução, numa só operação.
--
-- As demos mudam de mãos várias vezes por semana. Uma "troca" é: a reserva atual termina no momento
-- da troca e, no mesmo instante, começa outra da mesma viatura para o colega, até ao fim que a
-- original tinha. Feito numa transação para nunca ficar a viatura sem dono a meio (nem duplicada).
--
-- Corre com os direitos de quem chama (security invoker): o RLS da agenda_demos aplica-se e o
-- trigger agenda_demos_before valida e regista o autor. Só quem tem 'edit' no tab Agenda.
-- Idempotente.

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
  if p_momento is null or p_momento <= r.inicio or p_momento >= r.fim then
    raise exception 'A troca tem de ser entre % e %.',
      to_char(r.inicio at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'),
      to_char(r.fim at time zone 'Europe/Lisbon', 'DD/MM HH24:MI')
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
