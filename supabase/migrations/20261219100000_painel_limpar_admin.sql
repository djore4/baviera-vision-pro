-- Diário: o administrador limpa os pendentes em lote (por cartão).
--
-- A limpeza usa as mesmas peças que o vendedor (painel_baixas e as funções painel_*).
-- A única diferença está aqui: ao registar uma entrega, o administrador pode indicar uma
-- data até 2 anos atrás (para pôr em dia atrasos antigos); os restantes mantêm os 30 dias.
-- Idempotente.

create or replace function public.painel_registar_entrega(p_id uuid, p_data date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'Europe/Lisbon')::date;
  v_limite int := case when (select public.is_app_admin()) then 730 else 30 end;
begin
  if not (select public.has_access('painel')) then raise exception 'sem_acesso'; end if;
  if p_data is null or p_data > v_hoje or p_data < v_hoje - v_limite then
    raise exception 'data_invalida';
  end if;
  update public.control_records set status = 'Retail', date298 = p_data
   where id = p_id and status in ('Carteira', 'Matricula') and btrim(coalesce(mat, '')) <> '';
  if not found then raise exception 'registo_invalido'; end if;
end;
$$;

revoke all on function public.painel_registar_entrega(uuid, date) from public, anon;
grant execute on function public.painel_registar_entrega(uuid, date) to authenticated;
