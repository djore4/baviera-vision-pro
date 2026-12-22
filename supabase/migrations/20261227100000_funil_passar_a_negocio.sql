-- Funil VN: o vendedor gere os seus negócios e pede para os passar a Carteira.
--
-- 1. Vendedor (Aveiro, BMW VN): 'funil' passa de consulta a edição na matriz. A regra do que pode
--    escrever já existe (funil_negocio_meu, 20261123100000): só os seus negócios e só em Frio, Morno
--    ou Quente. Em Carteira (ou além) já não edita nem elimina.
-- 2. Passar a negócio (→ Carteira) é um pedido, com o método do Diário (painel_pedidos):
--    funil_pedir_carteira() — cria o pedido (tipo 'carteira') e avisa a administração.
--    painel_decidir()       — o administrador aprova (o negócio entra em Carteira com a data de
--                             negócio e o mês de entrega do pedido) ou rejeita, e avisa quem pediu.
-- 3. Enquanto espera, o vendedor continua a gerir o negócio. Um trigger mantém o pedido certo: a
--    descrição acompanha o negócio; se ele for eliminado ou sair do funil, o pedido fecha-se.
-- Idempotente.

-- ── 1. Matriz ───────────────────────────────────────────────────────────────────
update public.app_roles
   set permissions_matriz = jsonb_set(permissions_matriz, '{Aveiro,"BMW VN",funil}', '"edit"'::jsonb)
 where name = 'Vendedor' and not is_admin
   and permissions_matriz #>> '{Aveiro,"BMW VN",funil}' = 'view';

-- ── 2. Pedidos ──────────────────────────────────────────────────────────────────
alter table public.painel_pedidos drop constraint if exists painel_pedidos_tipo_check;
alter table public.painel_pedidos add constraint painel_pedidos_tipo_check
  check (tipo in ('baixa', 'repor', 'biz', 'entrega', 'reagendar', 'carteira'));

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
    when 'carteira'  then 'passar a negócio (Carteira, entrega ' || coalesce(p_dados ->> 'mes', '') || ')'
    else p_tipo end;
$$;

-- "Cliente · Modelo Versão (RESP)", para o administrador saber o que aprova.
create or replace function public.funil_pedido_descricao(p_cliente text, p_model text, p_version text, p_resp text)
returns text
language sql
immutable
set search_path = ''
as $$
  select concat_ws(' · ', nullif(btrim(coalesce(p_cliente, '')), ''),
                          nullif(btrim(concat_ws(' ', btrim(p_model), btrim(p_version))), ''))
         || ' (' || upper(btrim(coalesce(p_resp, ''))) || ')';
$$;

create or replace function public.funil_pedir_carteira(p_id uuid, p_neg date, p_mes text, p_nota text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower((select auth.jwt() ->> 'email'));
  v_hoje  date := (now() at time zone 'Europe/Lisbon')::date;
  v_nota  text := nullif(btrim(coalesce(p_nota, '')), '');
  v_nome  text;
  v_desc  text;
  v_dados jsonb;
  v_id    bigint;
  r       public.control_records%rowtype;
begin
  select * into r from public.control_records where id = p_id for update;
  -- Só o que a pessoa pode gerir: funil em edição, negócio seu, em Frio/Morno/Quente.
  if not found or not public.funil_negocio_meu(r.status, r.resp) then raise exception 'negocio_invalido'; end if;
  if btrim(coalesce(r.id_cliente, '')) = '' or btrim(coalesce(r.model, '')) = '' or btrim(coalesce(r.type, '')) = '' then
    raise exception 'negocio_incompleto';
  end if;
  if p_neg is null or p_neg > v_hoje or p_neg < v_hoje - 365 then raise exception 'data_neg_invalida'; end if;
  if coalesce(p_mes, '') !~ '^\d{4}/(0[1-9]|1[0-2])$' or p_mes < to_char(v_hoje, 'YYYY/MM') then
    raise exception 'mes_invalido';
  end if;
  if char_length(coalesce(v_nota, '')) > 300 then raise exception 'pedido_invalido'; end if;
  if exists (select 1 from public.painel_pedidos
              where regra = 'funil' and chave = p_id::text and estado = 'pendente') then
    raise exception 'pedido_pendente';
  end if;

  select u.nome into v_nome from public.app_users u where lower(u.email) = v_email limit 1;
  v_desc  := public.funil_pedido_descricao(r.id_cliente, r.model, r.version, r.resp);
  v_dados := jsonb_build_object('neg', p_neg, 'mes', p_mes, 'nota', v_nota);

  insert into public.painel_pedidos (tipo, regra, chave, dados, descricao, created_by, created_by_nome)
  values ('carteira', 'funil', p_id::text, v_dados, v_desc, v_email, v_nome)
  returning id into v_id;

  insert into public.notifications (title, body, audience, recipient_email, link, created_by, created_by_nome)
  values (
    'Funil · pedido de aprovação',
    format('%s pede para %s — %s%s.', coalesce(v_nome, v_email),
           public.painel_pedido_texto('carteira', v_dados), v_desc,
           case when v_nota is not null then ' · “' || v_nota || '”' else '' end),
    '@admin', null, '/painel', v_email, v_nome);

  return v_id;
end;
$$;

-- Igual à do Diário (20261225100000), mais o tipo 'carteira'.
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
  v_area  text;
begin
  if not (select public.is_app_admin()) then raise exception 'so_admin'; end if;
  select * into p from public.painel_pedidos where id = p_id for update;
  if not found or p.estado <> 'pendente' then raise exception 'pedido_decidido'; end if;

  -- Decide-se primeiro: o trigger do funil só fecha pedidos ainda pendentes. Se a alteração
  -- falhar a seguir, a exceção desfaz tudo.
  update public.painel_pedidos
     set estado = case when p_aprovar then 'aprovado' else 'rejeitado' end,
         decidido_por = v_admin, decidido_em = now(), nota_decisao = v_nota
   where id = p_id;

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
    elsif p.tipo = 'carteira' then
      update public.control_records
         set status = 'Carteira', neg = (p.dados ->> 'neg')::date, mes1 = p.dados ->> 'mes'
       where id = p.chave::uuid and status in ('Frio', 'Morno', 'Quente')
         and btrim(coalesce(id_cliente, '')) <> '' and btrim(coalesce(model, '')) <> '' and btrim(coalesce(type, '')) <> '';
      if not found then raise exception 'negocio_incompleto'; end if;
    end if;
  end if;

  v_area := case when p.tipo = 'carteira' then 'Funil' else 'Diário' end;
  select u.nome into v_nome from public.app_users u where lower(u.email) = v_admin limit 1;
  insert into public.notifications (title, body, audience, recipient_email, link, created_by, created_by_nome)
  values (
    v_area || case when p_aprovar then ' · pedido aprovado' else ' · pedido rejeitado' end,
    format('O teu pedido para %s%s foi %s%s.',
           public.painel_pedido_texto(p.tipo, p.dados),
           case when p.descricao is not null then ' — ' || p.descricao else '' end,
           case when p_aprovar then 'aprovado e já está em vigor' else 'rejeitado' end,
           case when v_nota is not null then ' · “' || v_nota || '”' else '' end),
    'all', p.created_by, case when p.tipo = 'carteira' then '/negocio/funil' else '/painel' end, v_admin, v_nome);
end;
$$;

-- ── 3. O pedido acompanha o negócio ─────────────────────────────────────────────
create or replace function public.funil_pedido_acompanha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.painel_pedidos
       set estado = 'rejeitado', decidido_em = now(), nota_decisao = 'Negócio eliminado',
           decidido_por = lower((select auth.jwt() ->> 'email'))
     where regra = 'funil' and chave = old.id::text and estado = 'pendente';
  elsif coalesce(new.status, '') not in ('Frio', 'Morno', 'Quente') then
    -- Movido à mão pela gestão: para Carteira (ou além) equivale a aprovar.
    update public.painel_pedidos
       set estado = case when new.status in ('Carteira', 'Matricula', 'Retail') then 'aprovado' else 'rejeitado' end,
           decidido_em = now(), nota_decisao = 'Estado alterado para ' || coalesce(new.status, '—'),
           decidido_por = lower((select auth.jwt() ->> 'email'))
     where regra = 'funil' and chave = new.id::text and estado = 'pendente';
  else
    update public.painel_pedidos
       set descricao = public.funil_pedido_descricao(new.id_cliente, new.model, new.version, new.resp)
     where regra = 'funil' and chave = new.id::text and estado = 'pendente';
  end if;
  return null;
end;
$$;

drop trigger if exists funil_pedido_acompanha on public.control_records;
create trigger funil_pedido_acompanha
  after delete or update of status, id_cliente, model, version, resp on public.control_records
  for each row when (old.status in ('Frio', 'Morno', 'Quente'))
  execute function public.funil_pedido_acompanha();

revoke all on function public.funil_pedido_descricao(text, text, text, text) from public, anon, authenticated;
revoke all on function public.funil_pedido_acompanha() from public, anon, authenticated;
revoke all on function public.funil_pedir_carteira(uuid, date, text, text) from public, anon;
grant execute on function public.funil_pedir_carteira(uuid, date, text, text) to authenticated;
revoke all on function public.painel_pedido_texto(text, jsonb) from public, anon;
revoke all on function public.painel_decidir(bigint, boolean, text) from public, anon;
grant execute on function public.painel_pedido_texto(text, jsonb) to authenticated;
grant execute on function public.painel_decidir(bigint, boolean, text) to authenticated;
