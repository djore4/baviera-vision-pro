import { supabase } from '@/integrations/supabase/client';
import { fetchAll } from '@/lib/paginar';
import { listSeguros, listVendidas } from '@/lib/seguros';
import { listEotContracts, listAgenda, type Scope } from '@/lib/eot';
import { listOcorrencias } from '@/lib/instalacoes';
import type { ExtrasPainel, StockVuPainel } from '@/lib/painel';

/* Carrega os dados de outros tabs que também geram avisos no Diário (ver
 * calcAlertasExtra). Cada fonte só se pede se a pessoa vê o tab e falha sozinha:
 * um tab indisponível nunca estraga o Diário. A RLS continua a ser a barreira real. */
export async function carregarExtrasPainel(
  canView: (tab: string) => boolean,
  eotScope: () => Scope,
): Promise<ExtrasPainel> {
  const tentar = async <T,>(ativo: boolean, f: () => Promise<T>): Promise<T | undefined> => {
    if (!ativo) return undefined;
    try { return await f(); } catch { return undefined; }
  };
  const scope = canView('end-of-term') ? eotScope() : null;
  const [seguros, vendidas, eot, agenda, stock, instalacoes] = await Promise.all([
    tentar(canView('seguros'), listSeguros),
    tentar(canView('seguros'), listVendidas),
    tentar(!!scope, () => listEotContracts(scope!, { hideClosed: true })),
    tentar(!!scope, () => listAgenda(scope!)),
    tentar(canView('stock'), () => fetchAll<StockVuPainel>((from, to) =>
      supabase.from('retomas').select('id, marca, modelo, matricula, data_entrada_stock, arquivada').eq('arquivada', false).order('id').range(from, to) as unknown as PromiseLike<{ data: StockVuPainel[] | null; error: { message: string } | null }>)),
    tentar(canView('instalacoes'), listOcorrencias),
  ]);
  return { seguros, vendidas, eot, agenda, stock, instalacoes };
}
