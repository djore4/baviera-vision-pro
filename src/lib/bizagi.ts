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

export interface ContagemResp {
  resp: string;
  n: number;
  /** Por antiguidade: menos de 15 dias, 15+ e 30+ (somam n). */
  recente: number;
  aviso: number;
  atrasado: number;
}

/** Contagem por responsável, do pior para o melhor: mais processos primeiro e, em empate,
 *  mais processos antigos (30+, depois 15+). */
export function porResponsavel(linhas: LinhaBizagi[]): ContagemResp[] {
  const m = new Map<string, ContagemResp>();
  for (const l of linhas) {
    const k = l.r.resp.trim() || '—';
    const c = m.get(k) ?? { resp: k, n: 0, recente: 0, aviso: 0, atrasado: 0 };
    c.n += 1; c[l.urgencia] += 1;
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) =>
    b.n - a.n || b.atrasado - a.atrasado || b.aviso - a.aviso || a.resp.localeCompare(b.resp, 'pt'));
}

/* ── Ordenação da tabela ──────────────────────────────────────────────────── */

export type ColunaBizagi = 'resp' | 'cliente' | 'viatura' | 'enc' | 'estado' | 'neg' | 'dias';
export type DirOrdem = 'asc' | 'desc';

const texto = (l: LinhaBizagi, c: ColunaBizagi): string => {
  switch (c) {
    case 'resp': return l.r.resp.trim();
    case 'cliente': return (l.r.cliente ?? '').trim();
    case 'viatura': return [l.r.model, l.r.version].filter(Boolean).join(' ').trim();
    case 'enc': return l.r.enc.trim();
    case 'estado': return (l.r.status ?? '').trim();
    default: return '';
  }
};

/** Ordena as linhas por uma coluna. Vazios ficam sempre no fim, seja qual for o sentido; em
 *  empate mantém-se a ordem de entrada (mais antigo primeiro). ENC compara como número. */
export function ordenarBizagi(linhas: LinhaBizagi[], col: ColunaBizagi, dir: DirOrdem): LinhaBizagi[] {
  const s = dir === 'asc' ? 1 : -1;
  return linhas.map((l, i) => ({ l, i })).sort((a, b) => {
    let d: number;
    if (col === 'dias' || col === 'neg') {
      // Data de fecho e "sem Bizagi há" são a mesma grandeza em sentidos opostos.
      d = col === 'dias' ? a.l.dias - b.l.dias : b.l.dias - a.l.dias;
    } else {
      const x = texto(a.l, col), y = texto(b.l, col);
      if (!x !== !y) return x ? -1 : 1;
      d = x.localeCompare(y, 'pt', { numeric: true, sensitivity: 'base' });
    }
    return s * d || a.i - b.i;
  }).map(({ l }) => l);
}
