-- Tab Agenda (Vendas VN): ver e agendar utilizações/empréstimos das viaturas demo de Aveiro.
--
-- Cada reserva ocupa uma viatura (chassis do parque `viaturas`) entre `inicio` e `fim` (hora exata).
-- 'interno': utilização da equipa; 'cliente': empréstimo/test drive a um cliente (nome obrigatório).
-- O responsável é um utilizador da plataforma (normalmente vendedor ou Genius); guarda-se o nome e o
-- email para a reserva sobreviver a mudanças em app_users.
--
-- Não é o tab Empréstimos (arquivado): esse usa a tabela antiga `demos`, sem ligação ao parque atual.
--
-- Acesso pela matriz de permissões (tab 'agenda'): 'view' consulta, 'edit' cria/altera/apaga.
-- Duas reservas da mesma viatura não se podem sobrepor (verificado no trigger, com lock por chassis).
-- Sem FK para viaturas: a tabela é partilhada com a plataforma Caetano e as vendidas saem dela;
-- a reserva fica, só deixa de aparecer na grelha. Regista em `historico`.
-- Idempotente.

create table if not exists public.agenda_demos (
  id                uuid primary key default gen_random_uuid(),
  chassis           text not null,
  inicio            timestamptz not null,
  fim               timestamptz not null,
  tipo              text not null default 'interno' check (tipo in ('interno', 'cliente')),
  responsavel_nome  text not null,
  responsavel_email text,
  cliente_nome      text,
  notas             text,
  created_by        text,
  updated_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint agenda_demos_periodo check (fim > inicio)
);

create index if not exists agenda_demos_chassis_periodo on public.agenda_demos (chassis, inicio, fim);
create index if not exists agenda_demos_fim on public.agenda_demos (fim);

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
  if new.fim <= new.inicio then raise exception 'O fim tem de ser depois do início.' using errcode = '22023'; end if;
  if new.fim - new.inicio > interval '90 days' then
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
  perform pg_advisory_xact_lock(hashtext('agenda_demos:' || new.chassis));
  select * into outra from public.agenda_demos a
   where a.chassis = new.chassis and a.id <> new.id
     and tstzrange(a.inicio, a.fim, '[)') && tstzrange(new.inicio, new.fim, '[)')
   order by a.inicio limit 1;
  if found then
    raise exception 'Viatura já ocupada de % a % (%).',
      to_char(outra.inicio at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'),
      to_char(outra.fim at time zone 'Europe/Lisbon', 'DD/MM HH24:MI'),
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

drop trigger if exists agenda_demos_before on public.agenda_demos;
create trigger agenda_demos_before before insert or update on public.agenda_demos
  for each row execute function public.agenda_demos_before();

create or replace function public.agenda_demos_historico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare r public.agenda_demos := case when tg_op = 'DELETE' then old else new end;
begin
  insert into public.historico (tabela, acao, registo_id, detalhes)
    values ('agenda_demos', tg_op, r.id::text,
            jsonb_build_object('por', lower(coalesce(auth.jwt() ->> 'email', '')), 'origem', 'baviera-vision-pro',
                               'chassis', r.chassis, 'inicio', r.inicio, 'fim', r.fim, 'tipo', r.tipo,
                               'responsavel', r.responsavel_nome, 'cliente', r.cliente_nome));
  return null;
end;
$$;
revoke all on function public.agenda_demos_historico() from public, anon, authenticated;

drop trigger if exists agenda_demos_historico on public.agenda_demos;
create trigger agenda_demos_historico after insert or update or delete on public.agenda_demos
  for each row execute function public.agenda_demos_historico();

alter table public.agenda_demos enable row level security;
drop policy if exists agenda_demos_select on public.agenda_demos;
drop policy if exists agenda_demos_write on public.agenda_demos;
create policy agenda_demos_select on public.agenda_demos for select to authenticated
  using ((select public.has_access('agenda', 'view')));
create policy agenda_demos_write on public.agenda_demos for all to authenticated
  using ((select public.has_access('agenda', 'edit')))
  with check ((select public.has_access('agenda', 'edit')));
revoke all on public.agenda_demos from anon;
grant select, insert, update, delete on public.agenda_demos to authenticated;

-- Viaturas demo de um local (por omissão Aveiro) para as linhas da agenda. Mesma regra do tab Demos
-- (estado_negocio diferente de 'VU', sem Motorrad), mas com o acesso do tab Agenda — quem agenda não
-- precisa de ter o tab Demos. Só os campos que a agenda mostra.
create or replace function public.agenda_viaturas(p_local text default 'Aveiro')
returns table (chassis text, matricula text, modelo text, versao text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.has_access('agenda', 'view')) then
    raise exception 'Sem acesso à Agenda.' using errcode = '42501';
  end if;
  return query
    select v.chassis, v.matricula, v.modelo, v.versao
      from public.viaturas v
     where v.estado_negocio is distinct from 'VU'
       and coalesce(v.marca::text, '') not ilike '%motorrad%'
       and exists (
         select 1
           from jsonb_array_elements_text(case jsonb_typeof(v.local)
                                            when 'array' then v.local
                                            when 'string' then jsonb_build_array(v.local)
                                            else '[]'::jsonb end) l(nome)
          where l.nome ilike '%' || p_local || '%')
     order by v.modelo nulls last, v.versao nulls last, v.matricula nulls last;
end;
$$;
revoke all on function public.agenda_viaturas(text) from public, anon;
grant execute on function public.agenda_viaturas(text) to authenticated;

-- Acesso inicial: cada célula (local × equipa) de cada perfil não administrador que já vê o tab Demos
-- fica com o mesmo nível na Agenda (view → view, edit → edit). Só acrescenta: não mexe onde já haja
-- valor. O resto ajusta-se na matriz do tab Utilizadores.
update public.app_roles r
   set permissions_matriz = (
         select coalesce(jsonb_object_agg(l.key, coalesce((
           select jsonb_object_agg(
                    e.key,
                    case when e.value->>'demos' in ('view', 'edit') and not (e.value ? 'agenda')
                         then e.value || jsonb_build_object('agenda', e.value->>'demos')
                         else e.value end)
             from jsonb_each(l.value) e
         ), '{}'::jsonb)), '{}'::jsonb)
           from jsonb_each(r.permissions_matriz) l
       ),
       updated_at = now()
 where not r.is_admin
   and jsonb_typeof(r.permissions_matriz) = 'object'
   and r.permissions_matriz <> '{}'::jsonb;
