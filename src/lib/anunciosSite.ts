import { supabase } from '@/integrations/supabase/client';

/* Anúncio de cada demo em caetano.pt (tabela demos_anuncios, migração 20261228100000). Quem
 * procura e grava é a edge function sync-anuncios: duas vezes por dia para todo o parque e,
 * a pedido, para a viatura aberta. */

export interface Anuncio {
  chassis: string;
  /** null = procurado e não encontrado no site. */
  url: string | null;
  /** Por ordem do site; a primeira é a principal. */
  fotos: string[];
  miniatura: string | null;
  /** Preço que o site mostra. */
  preco: number | null;
  matriculaSite: string | null;
  verificadoEm: string;
}

/** Ao abrir a ficha volta-se a consultar o site, exceto se já foi consultado há menos disto. */
export const VALIDADE_MIN = 10;

export const precisaAtualizar = (a: Anuncio | undefined, agora = Date.now()) =>
  !a || !(agora - new Date(a.verificadoEm).getTime() < VALIDADE_MIN * 60_000);

interface Linha {
  chassis: string; url: string | null; fotos: unknown; miniatura: string | null;
  preco: number | null; matricula_site: string | null; verificado_em: string;
}

const daLinha = (r: Linha): Anuncio => ({
  chassis: r.chassis, url: r.url, miniatura: r.miniatura,
  fotos: Array.isArray(r.fotos) ? r.fotos.filter((f): f is string => typeof f === 'string') : [],
  preco: r.preco == null ? null : Number(r.preco), matriculaSite: r.matricula_site, verificadoEm: r.verificado_em,
});

/** Anúncios das viaturas visíveis ao utilizador. Sem a tabela (migração por aplicar): null. */
export async function carregarAnuncios(): Promise<Record<string, Anuncio> | null> {
  const { data, error } = await supabase
    .from('demos_anuncios').select('chassis, url, fotos, miniatura, preco, matricula_site, verificado_em');
  if (error) return null;
  return Object.fromEntries((data ?? []).map(r => [r.chassis, daLinha(r)]));
}

/** Consulta o site agora para uma viatura. Lança erro com mensagem para o utilizador. */
export async function atualizarAnuncio(chassis: string): Promise<Anuncio> {
  const { data, error } = await supabase.functions.invoke('sync-anuncios', { body: { chassis } });
  if (error) {
    // Nas respostas de erro a mensagem da função vem no corpo.
    const corpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(corpo?.error ?? 'Não foi possível consultar o site.');
  }
  return daLinha((data as { anuncio: Linha }).anuncio);
}
