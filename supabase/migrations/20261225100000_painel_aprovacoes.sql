-- Diário: as alterações de quem não é administrador passam a precisar de aprovação.
--
-- 1. painel_pedidos: cada ação de um vendedor no Diário (dar baixa, repor um aviso, registar o
--    Bizagi, registar a entrega, reagendar) fica como pedido pendente. Nada muda em
--    control_records nem em painel_baixas até o administrador aprovar.
--    painel_pedir()   — cria o pedido e avisa a administração (notificação '@admin').
--    painel_decidir() — só o administrador: aprova (executa a alteração) ou rejeita, e avisa
--                       quem pediu (notificação dirigida).
-- 2. As vias diretas ficam só para o administrador: inserir/apagar em painel_baixas e as funções
--    painel_registar_biz / painel_registar_entrega / painel_reagendar.
-- 3. Notificações: cada pessoa apaga as suas (notification_apagadas, só para si). Uma notificação
--    só sai da lista de alguém quando essa pessoa a apaga (ou quando o administrador a apaga para todos).
-- Idempotente.

-- ── 1. Pedidos ──────────────────────────────────────────────────────────────────
create table if not exists public.painel_pedidos (
  id              bigint generated always as identity primary key,
  tipo            text not null check (tipo in ('baixa', 'repor', 'biz', 'entrega', 'reagendar')),
  regra           text not null,
  chave           text not null,                 -- control_records.id ou id do evento (como em painel_baixas)
  dados           jsonb not null default '{}'::jsonb, -- motivo/nota, biz, data, mes, baixa_id
  descricao       text,
  estado          text not null default 'pendente' check (estado in ('pendente', 'aprovado', 'rejeitado')),
  created_by      text not null,
  created_by_nome text,
  created_at      timestamptz not null default now(),
  decidido_por    text,
  decidido_em     timestamptz,
  nota_decisao    text check (nota_decisao is null or char_length(nota_decisao) <= 300)
);

-- Um só pedido pendente por aviso.
create unique index if not exists painel_pedidos_pendente_unico
  on public.painel_pedidos (regra, chave) where estado = 'pendente';
create index if not exists painel_pedidos_estado_idx on public.painel_pedidos (estado, created_at desc);

alter table public.painel_pedidos enable row level security;

-- O administrador vê todos; cada um vê os seus. Escritas só pelas funções abaixo.
drop policy if exists painel_pedidos_select on public.painel_pedidos;
create policy painel_pedidos_select on public.painel_pedidos for select to authenticated
  using ((select public.is_app_admin())
         or created_by = lower((select auth.jwt() ->> 'email')));

revoke all on public.painel_pedidos from anon;
revoke insert, update, delete on public.painel_pedidos from authenticated;
grant select on public.painel_pedidos to authenticated;

create or replace function public.painel_pedido_texto(p_tipo text, p_dados jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_tipo
    when 'baixa'     then 'dar baixa ao aviso (' || coalesce(p_dados ->> 'motivo', '') || ')'
    when 'repor'     then 'repor o aviso'
    when 'biz'       then 'registar o Bizagi ' || coalesce(p_dados ->> 'biz', '')
    when 'entrega'   then 'registar a entrega a ' || coalesce(to_char((p_dados ->> 'data')::date, 'DD/MM/YYYY'), '')
    when 'reagendar' then 'reagendar a entrega para ' || coalesce(p_dados ->> 'mes', '')
    else p_tipo end;
$$;

create or replace function public.painel_pedir(
  p_tipo text, p_regra text, p_chave text, p_dados jsonb default '{}'::jsonb, p_descricao text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower((select auth.jwt() ->> 'email'));
  v_nome  text;
  v_dados jsonb := coalesce(p_dados, '{}'::jsonb);
  v_id    bigint;
begin
  if not (select public.has_access('painel')) then raise exception 'sem_acesso'; end if;
  if p_tipo not in ('baixa', 'repor', 'biz', 'entrega', 'reagendar')
     or coalesce(btrim(p_regra), '') = '' or coalesce(btrim(p_chave), '') = '' then
    raise exception 'pedido_invalido';
  end if;
  -- Validação antecipada (a mesma que se repete ao aprovar).
  if p_tipo = 'baixa' and (coalesce(btrim(v_dados ->> 'motivo'), '') = ''
                           or char_length(coalesce(v_dados ->> 'nota', '')) > 300) then
    raise exception 'pedido_invalido';
  end if;
  if p_tipo = 'biz' and (coalesce(btrim(v_dados ->> 'biz'), '') = '' or char_length(v_dados ->> 'biz') > 40) then
    raise exception 'biz_invalido';
  end if;
  if p_tipo = 'entrega' and ((v_dados ->> 'data') is null
       or (v_dados ->> 'data')::date > (now() at time zone 'Europe/Lisbon')::date
       or (v_dados ->> 'data')::date < (now() at time zone 'Europe/Lisbon')::date - 30) then
    raise exception 'data_invalida';
  end if;
  if p_tipo = 'reagendar' and coalesce(v_dados ->> 'mes', '') !~ '^\d{4}/(0[1-9]|1[0-2])$' then
    raise exception 'mes_invalido';
  end if;
  if p_tipo = 'repor' and not exists (
       select 1 from public.painel_baixas b
        where b.id = (v_dados ->> 'baixa_id')::bigint and b.created_by = v_email) then
    raise exception 'pedido_invalido';
  end if;
  if exists (select 1 from public.painel_pedidos where regra = p_regra and chave = p_chave and estado = 'pendente') then
    raise exception 'pedido_pendente';
  end if;

  select u.nome into v_nome from public.app_users u where lower(u.email) = v_email limit 1;

  insert into public.painel_pedidos (tipo, regra, chave, dados, descricao, created_by, created_by_nome)
  values (p_tipo, p_regra, p_chave, v_dados, nullif(btrim(coalesce(p_descricao, '')), ''), v_email, v_nome)
  returning id into v_id;

  insert into public.notifications (title, body, audience, recipient_email, link, created_by, created_by_nome)
  values (
    'Diário · pedido de aprovação',
    format('%s pede para %s%s%s.',
           coalesce(v_nome, v_email),
           public.painel_pedido_texto(p_tipo, v_dados),
           case when nullif(btrim(coalesce(p_descricao, '')), '') is not null then ' — ' || btrim(p_descricao) else '' end,
           case when nullif(btrim(coalesce(v_dados ->> 'nota', '')), '') is not null then ' · “' || btrim(v_dados ->> 'nota') || '”' else '' end),
    '@admin', null, '/painel', v_email, v_nome);

  return v_id;
end;
$$;

create or replace function public.painel_decidir(p_id bigint, p_aprovar boolean, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin text := lower((select auth.jwt() ->> 'email'));
  v_nome  text;
  p       public.painel_pedidos%rowtype;
  v_hoje  date := (now() at time zone 'Europe/Lisbon')::date;
  v_nota  text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if not (select public.is_app_admin()) then raise exception 'so_admin'; end if;
  select * into p from public.painel_pedidos where id = p_id for update;
  if not found or p.estado <> 'pendente' then raise exception 'pedido_decidido'; end if;

  if p_aprovar then
    if p.tipo = 'baixa' then
      insert into public.painel_baixas (regra, chave, motivo, nota, descricao, created_by)
      values (p.regra, p.chave, p.dados ->> 'motivo', nullif(btrim(coalesce(p.dados ->> 'nota', '')), ''), p.descricao, p.created_by)
      on conflict (regra, chave) do nothing;
    elsif p.tipo = 'repor' then
      delete from public.painel_baixas where id = (p.dados ->> 'baixa_id')::bigint;
    elsif p.tipo = 'biz' then
      update public.control_records set biz = btrim(p.dados ->> 'biz')
       where id = p.chave::uuid and btrim(coalesce(biz, '')) = '';
      if not found then raise exception 'registo_invalido'; end if;
    elsif p.tipo = 'entrega' then
      if (p.dados ->> 'data')::date > v_hoje or (p.dados ->> 'data')::date < v_hoje - 730 then
        raise exception 'data_invalida';
      end if;
      update public.control_records set status = 'Retail', date298 = (p.dados ->> 'data')::date
       where id = p.chave::uuid and status in ('Carteira', 'Matricula') and btrim(coalesce(mat, '')) <> '';
      if not found then raise exception 'registo_invalido'; end if;
    elsif p.tipo = 'reagendar' then
      update public.control_records set mes1 = p.dados ->> 'mes'
       where id = p.chave::uuid and status in ('Carteira', 'Matricula');
      if not found then raise exception 'registo_invalido'; end if;
    end if;
  end if;

  update public.painel_pedidos
     set estado = case when p_aprovar then 'aprovado' else 'rejeitado' end,
         decidido_por = v_admin, decidido_em = now(), nota_decisao = v_nota
   where id = p_id;

  select u.nome into v_nome from public.app_users u where lower(u.email) = v_admin limit 1;
  insert into public.notifications (title, body, audience, recipient_email, link, created_by, created_by_nome)
  values (
    case when p_aprovar then 'Diário · pedido aprovado' else 'Diário · pedido rejeitado' end,
    format('O teu pedido para %s%s foi %s%s.',
           public.painel_pedido_texto(p.tipo, p.dados),
           case when p.descricao is not null then ' — ' || p.descricao else '' end,
           case when p_aprovar then 'aprovado e já está em vigor' else 'rejeitado' end,
           case when v_nota is not null then ' · “' || v_nota || '”' else '' end),
    'all', p.created_by, '/painel', v_admin, v_nome);
end;
$$;

revoke all on function public.painel_pedido_texto(text, jsonb) from public, anon;
revoke all on function public.painel_pedir(text, text, text, jsonb, text) from public, anon;
revoke all on function public.painel_decidir(bigint, boolean, text) from public, anon;
grant execute on function public.painel_pedido_texto(text, jsonb) to authenticated;
grant execute on function public.painel_pedir(text, text, text, jsonb, text) to authenticated;
grant execute on function public.painel_decidir(bigint, boolean, text) to authenticated;

-- ── 2. Vias diretas: só o administrador ─────────────────────────────────────────
drop policy if exists painel_baixas_insert on public.painel_baixas;
create policy painel_baixas_insert on public.painel_baixas for insert to authenticated
  with check ((select public.is_app_admin())
              and created_by = lower((select auth.jwt() ->> 'email')));

drop policy if exists painel_baixas_delete on public.painel_baixas;
create policy painel_baixas_delete on public.painel_baixas for delete to authenticated
  using ((select public.is_app_admin()));

create or replace function public.painel_registar_biz(p_id uuid, p_biz text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_biz, ''));
begin
  if not (select public.is_app_admin()) then raise exception 'so_admin'; end if;
  if v = '' or char_length(v) > 40 then raise exception 'biz_invalido'; end if;
  update public.control_records set biz = v
   where id = p_id and btrim(coalesce(biz, '')) = '';
  if not found then raise exception 'registo_invalido'; end if;
end;
$$;

create or replace function public.painel_registar_entrega(p_id uuid, p_data date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'Europe/Lisbon')::date;
begin
  if not (select public.is_app_admin()) then raise exception 'so_admin'; end if;
  if p_data is null or p_data > v_hoje or p_data < v_hoje - 730 then
    raise exception 'data_invalida';
  end if;
  update public.control_records set status = 'Retail', date298 = p_data
   where id = p_id and status in ('Carteira', 'Matricula') and btrim(coalesce(mat, '')) <> '';
  if not found then raise exception 'registo_invalido'; end if;
end;
$$;

create or replace function public.painel_reagendar(p_id uuid, p_mes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_app_admin()) then raise exception 'so_admin'; end if;
  if p_mes is null or p_mes !~ '^\d{4}/(0[1-9]|1[0-2])$' then raise exception 'mes_invalido'; end if;
  update public.control_records set mes1 = p_mes
   where id = p_id and status in ('Carteira', 'Matricula');
  if not found then raise exception 'registo_invalido'; end if;
end;
$$;

-- ── 3. Notificações: cada um apaga as suas ──────────────────────────────────────
create table if not exists public.notification_apagadas (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_email      text not null,
  created_at      timestamptz not null default now(),
  primary key (notification_id, user_email)
);

alter table public.notification_apagadas enable row level security;

drop policy if exists notification_apagadas_select on public.notification_apagadas;
drop policy if exists notification_apagadas_insert on public.notification_apagadas;
drop policy if exists notification_apagadas_delete on public.notification_apagadas;
create policy notification_apagadas_select on public.notification_apagadas for select to authenticated
  using (user_email = lower((select auth.jwt() ->> 'email')));
create policy notification_apagadas_insert on public.notification_apagadas for insert to authenticated
  with check ((select public.is_platform_user()) and user_email = lower((select auth.jwt() ->> 'email')));
create policy notification_apagadas_delete on public.notification_apagadas for delete to authenticated
  using (user_email = lower((select auth.jwt() ->> 'email')));

revoke all on public.notification_apagadas from anon;
revoke update on public.notification_apagadas from authenticated;
grant select, insert, delete on public.notification_apagadas to authenticated;
