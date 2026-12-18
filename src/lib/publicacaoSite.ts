import { supabase } from '@/integrations/supabase/client';

/* Preço por publicar no site (caetano.pt). Quando o PVP Final de um demo muda, a base de dados
 * marca a viatura como pendente (tabela demos_publicacao_site, migração 20261221100000) até
 * alguém confirmar que o anúncio foi atualizado. Ao fim de 24 h os administradores são avisados. */

export interface PubPendente {
  chassis: string;
  /** Preço atual na plataforma (o que tem de estar no site). */
  preco: number;
  /** Último preço confirmado no site; null = viatura nova, ainda não publicada. */
  precoSite: number | null;
  alteradoEm: string;
  alteradoPor: string | null;
}

/** Prazo para atualizar o site; depois disto a pendência está atrasada (e os admins são avisados). */
export const PRAZO_PUBLICACAO_H = 24;

export function horasDesde(iso: string, agora = Date.now()): number {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.max(0, Math.floor((agora - t) / 3_600_000)) : 0;
}

export const pubAtrasada = (p: Pick<PubPendente, 'alteradoEm'>, agora = Date.now()) =>
  horasDesde(p.alteradoEm, agora) >= PRAZO_PUBLICACAO_H;

export function fmtHa(horas: number): string {
  if (horas < 1) return 'há menos de 1 h';
  if (horas < 48) return `há ${horas} h`;
  return `há ${Math.floor(horas / 24)} dias`;
}

/** Pendências visíveis ao utilizador. Sem a tabela (migração por aplicar): lista vazia. */
export async function carregarPendentes(): Promise<Record<string, PubPendente>> {
  const { data, error } = await supabase
    .from('demos_publicacao_site')
    .select('chassis, preco, preco_site, alterado_em, alterado_por')
    .eq('pendente', true);
  if (error) return {};
  const out: Record<string, PubPendente> = {};
  for (const r of data ?? []) {
    out[r.chassis] = {
      chassis: r.chassis, preco: Number(r.preco),
      precoSite: r.preco_site == null ? null : Number(r.preco_site),
      alteradoEm: r.alterado_em, alteradoPor: r.alterado_por,
    };
  }
  return out;
}
