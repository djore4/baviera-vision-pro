-- Tab Leads CME (Vendas VN) e remoção do tab Bimby.
--
-- Lead CME: oportunidade que o concessionário abre na plataforma da BMW para ser adjudicada a oferta
-- de instalação da wallbox BMW. O que importa controlar é a DATA DE ABERTURA: os BEV têm previsões de
-- entrega diferentes e o bom procedimento é abrir a lead cerca de 2 meses antes da entrega.
--
-- A data guarda-se numa tabela própria, chaveada pela ENC (encomenda), e não numa coluna de
-- control_records: a importação do Excel e o restauro de cópias apagam e reinserem todas as linhas
-- (replace_rows), o que levaria as datas. A ENC existe desde o fecho do negócio (o chassis só aparece
-- mais tarde, quando a lead já devia estar aberta). Mesmo padrão de parque_entradas.
--
-- Escrever: quem tem 'edit' no tab leads-cme (administradores incluídos, ver access_rank).
-- Ler: quem tem 'view'; o Diário também lê (aviso "BEV sem chassis: abrir Lead CME?") — por isso a
-- leitura é aberta a qualquer utilizador autenticado: só expõe ENC + data, sem dados do cliente.
-- Idempotente.

create table if not exists public.leads_cme (
  enc         text primary key check (enc = upper(btrim(enc)) and enc <> ''),
  aberta_em   date not null,
  notas       text,
  updated_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.leads_cme_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.enc := upper(btrim(new.enc));
  if new.aberta_em > current_date then
    raise exception 'A data de abertura da lead não pode estar no futuro.' using errcode = '22023';
  end if;
  new.updated_by := lower(coalesce(auth.jwt() ->> 'email', ''));
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end;
$$;
revoke all on function public.leads_cme_before() from public, anon, authenticated;

drop trigger if exists leads_cme_before on public.leads_cme;
create trigger leads_cme_before before insert or update on public.leads_cme
  for each row execute function public.leads_cme_before();

alter table public.leads_cme enable row level security;
drop policy if exists leads_cme_select on public.leads_cme;
drop policy if exists leads_cme_write on public.leads_cme;
create policy leads_cme_select on public.leads_cme for select to authenticated using (true);
create policy leads_cme_write on public.leads_cme for all to authenticated
  using ((select public.has_access('leads-cme', 'edit')))
  with check ((select public.has_access('leads-cme', 'edit')));
revoke all on public.leads_cme from anon;
grant select, insert, update, delete on public.leads_cme to authenticated;

-- Acesso inicial: cada célula (local × equipa) que já tem a Carteira fica com o mesmo nível em
-- "leads-cme" (view → view, edit → edit). Não mexe em administradores nem onde já haja valor;
-- o resto ajusta-se na matriz do tab Utilizadores.
update public.app_roles r
   set permissions_matriz = (
         select coalesce(jsonb_object_agg(l.key, coalesce((
           select jsonb_object_agg(
                    e.key,
                    case when e.value->>'carteira' in ('view', 'edit') and not (e.value ? 'leads-cme')
                         then e.value || jsonb_build_object('leads-cme', e.value->>'carteira')
                         else e.value end)
             from jsonb_each(l.value) e
         ), '{}'::jsonb)), '{}'::jsonb)
           from jsonb_each(r.permissions_matriz) l
       ),
       updated_at = now()
 where not r.is_admin
   and jsonb_typeof(r.permissions_matriz) = 'object'
   and r.permissions_matriz <> '{}'::jsonb;

-- Bimby: tab removido. Limpa as exceções de acesso que ficaram para ele (a matriz ignora chaves
-- desconhecidas).
delete from public.app_access_exceptions where tab = 'bimby';
