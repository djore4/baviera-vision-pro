-- Objetivos VN: QoR e BEV passam a ter objetivo mensal próprio, ao lado do orçamento
-- GSC (Caetano) e do objetivo BMW. Ficam na mesma tabela objetivos_orcamento, com os
-- tipos 'QOR' e 'BEV' (unidades de retail por mês). Alimentam os gauges QoR e BEV do
-- Negócio VN. As políticas RLS da tabela não mudam.
--
-- Compatível com o código anterior (que só lê/grava GSC e BMW). O código novo grava
-- QoR/BEV numa escrita separada: sem esta migração, essa escrita falha com aviso e
-- os orçamentos GSC/BMW gravam-se na mesma.

alter table public.objetivos_orcamento
  drop constraint if exists objetivos_orcamento_tipo_check;

alter table public.objetivos_orcamento
  add constraint objetivos_orcamento_tipo_check
  check (tipo = any (array['GSC'::text, 'BMW'::text, 'QOR'::text, 'BEV'::text]));
