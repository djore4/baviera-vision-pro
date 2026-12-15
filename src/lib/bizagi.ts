import type { ControlRecord } from '@/types/data';
import { BIZAGI_DESDE, BIZAGI_RESP_EXCLUIDO, PRAZOS } from '@/lib/painel';

/* ── Kaizen · Bizagi ──────────────────────────────────────────────────────────
 * Negócios com data de fecho (NEG) e ainda sem número de processo Bizagi. Mesmos critérios
 * do aviso "Negócio fechado sem Bizagi" do Diário (negócios de 2026 em diante, sem o resp
 * excluído), mas sem esperar pelo prazo: aparecem logo no dia do fecho, para se tratar antes
 * de virar aviso. Funções puras: a página só as chama e desenha.
 * ──────────────────────────────────────────────────────────────────────────── */

export type UrgenciaBizagi = 'atrasado' | 'aviso' | 'recente';

export interface LinhaBizagi {
  r: ControlRecord;
  /** Dias desde a data de fecho (0 no próprio dia). */
  dias: number;
  urgencia: UrgenciaBizagi;
}

const DIA_MS = 86_400_000;
const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Negócio fechado (tem NEG) que ainda não tem Bizagi e entra no controlo. */
export const semBizagi = (r: ControlRecord): boolean =>
  !!r.neg && r.neg >= BIZAGI_DESDE && !r.biz.trim() && r.resp.trim() !== BIZAGI_RESP_EXCLUIDO;

/** 'aviso' a partir do prazo do Diário (o aviso já lá aparece); 'atrasado' a partir do dobro. */
export function urgenciaBizagi(dias: number): UrgenciaBizagi {
  if (dias >= PRAZOS.bizagiDias * 2) return 'atrasado';
  if (dias >= PRAZOS.bizagiDias) return 'aviso';
  return 'recente';
}

/** Linhas do sub-tab, do fecho mais antigo para o mais recente. */
export function linhasSemBizagi(control: ControlRecord[], hoje: Date): LinhaBizagi[] {
  const h = inicioDoDia(hoje).getTime();
  return control.filter(semBizagi).map(r => {
    const dias = Math.max(0, Math.round((h - inicioDoDia(r.neg!).getTime()) / DIA_MS));
    return { r, dias, urgencia: urgenciaBizagi(dias) };
  }).sort((a, b) => b.dias - a.dias || a.r.resp.localeCompare(b.r.resp, 'pt'));
}

/** Contagem por responsável, do que tem mais para o que tem menos. */
export function porResponsavel(linhas: LinhaBizagi[]): { resp: string; n: number }[] {
  const m = new Map<string, number>();
  for (const l of linhas) { const k = l.r.resp.trim() || '—'; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([resp, n]) => ({ resp, n })).sort((a, b) => b.n - a.n || a.resp.localeCompare(b.resp, 'pt'));
}
