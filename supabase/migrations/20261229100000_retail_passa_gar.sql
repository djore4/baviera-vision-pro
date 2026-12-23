-- Retail ⇒ GAR: quando um negócio passa a Retail, a garantia de entrega passa de nGAR a GAR.
--
--  * Vale para o VN (control_records, estado 'Retail') e para o VU (control_records_vu,
--    estado 'RETAIL'): compara sem maiúsculas.
--  * Só na transição (UPDATE em que o estado muda para Retail), venha ela do editor, do
--    certificado de entrega do painel, da importação de faturas ou da plataforma VU.
--  * Não corre em INSERT: repor um backup (replace_rows apaga e insere tudo) não mexe nos
--    retails antigos que estejam como nGAR. Também não toca em registos já em Retail.
--  * Depois da transição o GAR continua editável à mão (o trigger não volta a correr).

create or replace function public.retail_passa_gar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if upper(coalesce(new.status, '')) = 'RETAIL'
     and upper(coalesce(old.status, '')) is distinct from 'RETAIL'
     and upper(coalesce(new.gar, '')) = 'NGAR' then
    new.gar := 'GAR';
  end if;
  return new;
end;
$$;

drop trigger if exists retail_passa_gar on public.control_records;
create trigger retail_passa_gar before update of status on public.control_records
  for each row execute function public.retail_passa_gar();

drop trigger if exists retail_passa_gar on public.control_records_vu;
create trigger retail_passa_gar before update of status on public.control_records_vu
  for each row execute function public.retail_passa_gar();
