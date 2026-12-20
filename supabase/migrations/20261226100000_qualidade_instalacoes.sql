-- Qualidade ↔ Instalações (pedido do João, 20/12/2026): o controlo das ações é todo feito
-- no tab Qualidade. As ações sobre instalações (tema 'instalacoes' ou ligadas a uma
-- ocorrência) aparecem no tab Instalações só para leitura.
--  · novo tema 'instalacoes';
--  · quem tem acesso a 'instalacoes' passa a ler essas ações (sem escrita: insert/update/delete
--    continuam a exigir a chave 'qualidade' ou administrador);
--  · sai o fecho automático das ações quando a ocorrência fica resolvida.

alter table public.qualidade_acoes drop constraint if exists qualidade_acoes_tema_check;
alter table public.qualidade_acoes add constraint qualidade_acoes_tema_check
  check (tema in ('retail_standard', 'kaizen', 'sst', 'ambiente', 'imagem', 'instalacoes',
                  'compras', 'formacao', 'indicadores', 'satisfacao', 'outro'));

drop policy if exists qualidade_acoes_select_instalacoes on public.qualidade_acoes;
create policy qualidade_acoes_select_instalacoes on public.qualidade_acoes
  for select to authenticated
  using ((tema = 'instalacoes' or ocorrencia_id is not null) and (select public.has_access('instalacoes')));

drop trigger if exists qualidade_fecha_por_ocorrencia on public.instalacoes_ocorrencias;
drop function if exists public.qualidade_fecha_por_ocorrencia();
