import type { ControlRecord } from '@/types/data';
import { getDeliveryMonth, isRetailType } from '@/lib/viaturas';

/* ── Negócio VN: WIP + Produção + Carteira num só tab ─────────────────────────
 * Funções puras por trás do tab Negócio VN (protótipo, só administradores). Os três
 * tabs atuais leem os mesmos registos e diferem no filtro e no eixo temporal; aqui
 * fixa-se uma definição única e junta-se tudo numa ponte:
 *
 *   Carteira no início + Entradas − Entregas = Carteira no fim
 *
 * Definições (chaves de mês 'AAAA/MM'):
 * - Universo: estados Carteira, Matrícula e Retail.
 * - Herdado: negócio do universo sem data de negócio (carteira recebida antes de
 *   haver registo de NEG). Entra na ponte como saldo inicial, nunca como entrada.
 * - Entrada: negócio do universo com NEG no mês.
 * - Entregue: estado Retail, ou VP já faturado (DFAT) ainda em Carteira/Matrícula.
 *   Conta no mês de entrega (MES1, ou a data 298 quando o MES1 não é AAAA/MM),
 *   como no WIP.
 * - Em carteira: do universo e ainda não entregue.
 * Anulações não entram: enquanto não houver um estado Anulado, apagar um negócio
 * tira-o de todos os meses (a ponte fecha, mas reescreve o passado).
 * ──────────────────────────────────────────────────────────────────────────── */

const UNIVERSO = new Set(['Carteira', 'Matricula', 'Retail']);

export const mesKey = (d: Date): string => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;

export function nextMonth(k: string): string {
  const [y, m] = k.split('/').map(Number);
  return m === 12 ? `${y + 1}/01` : `${y}/${String(m + 1).padStart(2, '0')}`;
}

/** Meses de `from` a `to`, inclusive. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to && out.length < 240; k = nextMonth(k)) out.push(k);
  return out;
}

export const noUniverso = (r: ControlRecord) => UNIVERSO.has(r.status);
export const isHerdado = (r: ControlRecord) => noUniverso(r) && !r.neg;
export const isEntregue = (r: ControlRecord) =>
  noUniverso(r) && (r.status === 'Retail' || (r.type === 'VP' && !!r.dfat));
export const isEmCarteira = (r: ControlRecord) => noUniverso(r) && !isEntregue(r);
export const mesNegocio = (r: ControlRecord): string | null => (r.neg ? mesKey(r.neg) : null);
export const mesEntrega = (r: ControlRecord): string => getDeliveryMonth(r);

/** Negócios em carteira no 1.º dia do mês `m`. */
export function carteiraNoInicio(records: ControlRecord[], m: string): number {
  return records.filter(r => {
    if (!noUniverso(r)) return false;
    const neg = mesNegocio(r);
    const jaEntrou = neg === null || neg < m;
    const jaSaiu = isEntregue(r) && mesEntrega(r) < m;
    return jaEntrou && !jaSaiu;
  }).length;
}

export interface Ponte {
  inicio: number;
  entradas: number;
  entregas: number;
  /** Entregas de negócios herdados (incluídas em `entregas`). */
  entregasHerdadas: number;
  fim: number;
}

/** Ponte da carteira para um conjunto contíguo de meses (ordenados). */
export function ponte(records: ControlRecord[], meses: string[]): Ponte {
  const set = new Set(meses);
  const first = meses[0];
  const last = meses[meses.length - 1];
  const entregues = records.filter(r => isEntregue(r) && set.has(mesEntrega(r)));
  return {
    inicio: carteiraNoInicio(records, first),
    entradas: records.filter(r => noUniverso(r) && set.has(mesNegocio(r) ?? '')).length,
    entregas: entregues.length,
    entregasHerdadas: entregues.filter(isHerdado).length,
    fim: carteiraNoInicio(records, nextMonth(last)),
  };
}

/** Primeiro mês com data de negócio (início da ponte); null sem nenhuma. */
export function primeiroMesNegocio(records: ControlRecord[]): string | null {
  let min: string | null = null;
  records.forEach(r => {
    const k = noUniverso(r) ? mesNegocio(r) : null;
    if (k && (min === null || k < min)) min = k;
  });
  return min;
}

/** Retails que contam para os objetivos (como no WIP: tipos de retail, estado Retail). */
export const contaParaObjetivo = (r: ControlRecord) => r.status === 'Retail' && isRetailType(r.type);

/** Distribuição da carteira atual por mês de entrega. */
export function carteiraPorMes(records: ControlRecord[]): { mes: string; carteira: number; matricula: number; herdados: number }[] {
  const map: Record<string, { carteira: number; matricula: number; herdados: number }> = {};
  records.filter(isEmCarteira).forEach(r => {
    const k = mesEntrega(r) || '—';
    map[k] ??= { carteira: 0, matricula: 0, herdados: 0 };
    if (isHerdado(r)) map[k].herdados++;
    else if (r.status === 'Matricula') map[k].matricula++;
    else map[k].carteira++;
  });
  return Object.keys(map).sort().map(mes => ({ mes, ...map[mes] }));
}

export interface PontoCarteira { mes: string; valor: number }

/** Carteira no dia 1 de cada um dos últimos `n` meses (incluindo o atual), reconstruída a partir dos
 *  registos de hoje com a regra de `carteiraNoInicio`. Não começa antes do 1.º mês com data de negócio. */
export function carteiraDia1(records: ControlRecord[], hoje: Date, n: number): PontoCarteira[] {
  const fim = mesKey(hoje);
  const primeiro = primeiroMesNegocio(records);
  if (!primeiro) return [];
  let inicio = fim;
  for (let i = 1; i < n; i++) {
    const [y, m] = inicio.split('/').map(Number);
    inicio = m === 1 ? `${y - 1}/12` : `${y}/${String(m - 1).padStart(2, '0')}`;
  }
  // Antes do 1.º mês com data de negócio a carteira só teria os negócios herdados: não se mostra.
  return monthRange(inicio > primeiro ? inicio : primeiro, fim).map(mes => ({ mes, valor: carteiraNoInicio(records, mes) }));
}

export interface PrevisaoCarteira extends PontoCarteira {
  /** Carteira a dia 1 do mês atual. */
  inicio: number;
  /** Negócios fechados este mês até hoje. */
  entradas: number;
  /** Já entregues este mês. */
  entregas: number;
  /** Ainda em carteira com entrega prevista até ao fim deste mês (inclui os atrasados). */
  porEntregar: number;
  /** Dos `porEntregar`, os que tinham entrega prevista para um mês anterior. */
  atrasados: number;
  /** Estimativa dos negócios ainda por fechar este mês que ficam em carteira. */
  novos: number;
}

/** Meses completos que dão o ritmo de novos negócios. */
const MESES_RITMO = 3;

/** Negócios por fechar até ao fim do mês: média dos últimos meses completos, proporcional aos dias que faltam
 *  (hoje não conta). Só entram os que ficaram em carteira no fim do próprio mês: um negócio fechado e entregue
 *  no mesmo mês não faz subir a carteira. */
function novosPorFechar(records: ControlRecord[], hoje: Date): number {
  const primeiro = primeiroMesNegocio(records);
  const meses = Array.from({ length: MESES_RITMO }, (_, i) => mesKey(new Date(hoje.getFullYear(), hoje.getMonth() - 1 - i, 1)))
    .filter(m => primeiro !== null && m >= primeiro);
  if (meses.length === 0) return 0;
  const ficaram = records.filter(r => {
    const neg = noUniverso(r) ? mesNegocio(r) : null;
    return neg !== null && meses.includes(neg) && !(isEntregue(r) && mesEntrega(r) <= neg);
  }).length;
  const dias = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  return Math.round((ficaram / meses.length) * ((dias - hoje.getDate()) / dias));
}

/** Estimativa da carteira no dia 1 do mês seguinte: início do mês + entradas até hoje − entregas até hoje
 *  − previstos por entregar + negócios ainda por fechar (ver `novosPorFechar`). */
export function previsaoCarteira(records: ControlRecord[], hoje: Date): PrevisaoCarteira {
  const atual = mesKey(hoje);
  const mes = nextMonth(atual);
  const p = ponte(records, [atual]);
  // Sem mês de entrega definido (ou por extenso) não se assume entrega.
  const pendentes = records.filter(r => {
    const neg = mesNegocio(r);
    return isEmCarteira(r) && (neg === null || neg < mes) && /^\d{4}\/\d{2}$/.test(mesEntrega(r)) && mesEntrega(r) <= atual;
  });
  const novos = novosPorFechar(records, hoje);
  return {
    mes, valor: p.fim - pendentes.length + novos, inicio: p.inicio, entradas: p.entradas, entregas: p.entregas,
    porEntregar: pendentes.length, atrasados: pendentes.filter(r => mesEntrega(r) < atual).length, novos,
  };
}

/** Último mês com entregas previstas na Carteira ('AAAA/MM'): nunca antes do mês atual nem mais de 24 meses à frente. */
export function ultimoMesPrevisto(records: ControlRecord[], hoje: string): string {
  const [y, m] = hoje.split('/').map(Number);
  const t = y * 12 + m - 1 + 24;
  const teto = `${Math.floor(t / 12)}/${String((t % 12) + 1).padStart(2, '0')}`;
  let max = hoje;
  for (const r of records) {
    if (!isEmCarteira(r)) continue;
    const k = mesEntrega(r);
    if (/^\d{4}\/\d{2}$/.test(k) && k > max && k <= teto) max = k;
  }
  return max;
}
