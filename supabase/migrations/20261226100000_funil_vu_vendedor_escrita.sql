-- Funil VU: o vendedor passa a poder criar, editar e eliminar os SEUS negócios, como já acontece
-- no Funil VN (migração 20261123100000_funil_vendedor_escrita).
--
-- Até aqui control_records_vu só aceitava escrita de quem edita 'dados', pelo que dar
-- 'funil-vu: edit' na matriz não tinha efeito (nem na interface, nem na base de dados).
--
-- Regra nova (só acrescenta; quem edita 'dados' continua a escrever tudo):
--   quem tem 'funil-vu' em edição escreve numa linha se
--     * o estado (antigo e novo) é do funil: FRIO, MORNO ou QUENTE; e
--     * o RESP (antigo e novo) são as iniciais da própria pessoa (minhas_iniciais).
--   Não altera a matriz de ninguém. Idempotente.

create or replace function public.funil_vu_negocio_meu(p_status text, p_resp text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_access('funil-vu', 'edit')
     and upper(coalesce(p_status, '')) in ('FRIO', 'MORNO', 'QUENTE')
     and upper(btrim(coalesce(p_resp, ''))) = any (public.minhas_iniciais());
$$;

revoke all on function public.funil_vu_negocio_meu(text, text) from public, anon;
grant execute on function public.funil_vu_negocio_meu(text, text) to authenticated;

drop policy if exists control_records_vu_insert on public.control_records_vu;
create policy control_records_vu_insert on public.control_records_vu for insert to authenticated
  with check (
    (select public.has_access('dados', 'edit'))
    or (select public.funil_vu_negocio_meu(status, resp))
  );

drop policy if exists control_records_vu_update on public.control_records_vu;
create policy control_records_vu_update on public.control_records_vu for update to authenticated
  using (
    (select public.has_access('dados', 'edit'))
    or (select public.funil_vu_negocio_meu(status, resp))
  )
  with check (
    (select public.has_access('dados', 'edit'))
    or (select public.funil_vu_negocio_meu(status, resp))
  );

drop policy if exists control_records_vu_delete on public.control_records_vu;
create policy control_records_vu_delete on public.control_records_vu for delete to authenticated
  using (
    (select public.has_access('dados', 'edit'))
    or (select public.funil_vu_negocio_meu(status, resp))
  );
