-- Demos: a comissão/animação adicional (demos_premios) passa a ter datas de validade e uma descrição.
--  * inicio / fim: o período em que vale (vazio = sem limite). O Diário mostra, em "Comissões e
--    animações em vigor", as viaturas cujo período inclui o dia de hoje.
--  * descricao: o nome da ação (p. ex. "Animação de Natal").
-- As políticas de acesso não mudam (as de 20261111163145). Idempotente.

alter table public.demos_premios add column if not exists inicio date;
alter table public.demos_premios add column if not exists fim date;
alter table public.demos_premios add column if not exists descricao text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'demos_premios_periodo_check') then
    alter table public.demos_premios
      add constraint demos_premios_periodo_check check (inicio is null or fim is null or fim >= inicio);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'demos_premios_descricao_check') then
    alter table public.demos_premios
      add constraint demos_premios_descricao_check check (descricao is null or char_length(descricao) <= 120);
  end if;
end
$$;
