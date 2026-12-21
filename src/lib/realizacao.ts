import { ajusteRetails, getDeliveryMonth, isRetailType } from '@/lib/viaturas';
import type { ControlRecord, ObjetivoTotal } from '@/types/data';

/* ── Realização vs Objetivo (VN) ───────────────────────────────────────────────
 * Contas dos dois gauges da WIP VN (Faturas vs orçamento Caetano; Retails vs
 * objetivo BMW), partilhadas com o Negócio VN. São do total VN do período: os
 * objetivos são por concessão e mês, por isso não respondem a filtros de
 * vendedor, modelo, etc.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface Realizacao {
  faturas: number; retails: number; faturasPrevisao: number; retailsPrevisao: number;
  /** Ajuste excecional já somado a `retails` (0 sem ajuste no período). */
  retailsAjuste: number;
  targetCaetano: number; targetBMW: number;
  faturasPct: number; retailsPct: number; faturasPrevPct: number; retailsPrevPct: number;
  /** Retails QoR e BEV contra o objetivo próprio de cada um (mesma regra dos retails). */
  qor: GaugeFlag; bev: GaugeFlag;
}

export interface GaugeFlag { atual: number; previsao: number; target: number; pct: number; prevPct: number }

export function normalizeMonthKey(mes: string): string | null {
  if (!mes) return null;
  if (/^\d{4}\/\d{2}$/.test(mes)) return mes;
  const d = new Date(mes);
  if (!isNaN(d.getTime())) return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const ptMonths: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
  const match = mes.match(/^(\w{3})\W*(\d{4})$/i);
  if (match) { const m = ptMonths[match[1].toLowerCase()]; if (m) return `${match[2]}/${String(m).padStart(2, '0')}`; }
  const match2 = mes.match(/^(\d{1,2})\/(\d{4})$/);
  if (match2) return `${match2[2]}/${String(Number(match2[1])).padStart(2, '0')}`;
  return null;
}

/** Realização no período (chaves 'AAAA/MM'; conjunto vazio = todos os meses). */
export function calcRealizacao(control: ControlRecord[], objetivos: Pick<ObjetivoTotal, 'mes' | 'orcado' | 'range2' | 'qor' | 'bev'>[], selectedMonthKeys: Set<string>): Realizacao {
  const matchingObj = objetivos.filter(o => {
    if (selectedMonthKeys.size === 0) return true;
    if (selectedMonthKeys.has(o.mes)) return true;
    const normalized = normalizeMonthKey(o.mes);
    return normalized ? selectedMonthKeys.has(normalized) : false;
  });
  const targetCaetano = matchingObj.reduce((s, o) => s + o.orcado, 0); // objetivo Caetano (GSC)
  const targetBMW = matchingObj.reduce((s, o) => s + o.range2, 0);     // objetivo BMW

  // Conta as datas (fatura / retail) que caem no período selecionado.
  const inPeriod = (d: Date | null) => {
    if (!d) return false;
    if (selectedMonthKeys.size === 0) return true;
    return selectedMonthKeys.has(`${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const monthInPeriod = (key: string) => selectedMonthKeys.size === 0 || selectedMonthKeys.has(key);
  // Regra de negócio: os VP contam para FATURAS mas NÃO para RETAILS. Os
  // retails são VN/VD/RMK. Faz parte da previsão: já realizado (date298 no
  // período) ou carteira/matrícula com mês de entrega previsto para o período.
  const inPrevisao = (r: ControlRecord) => {
    if (inPeriod(r.date298)) return true;
    if (r.status === 'Carteira' || r.status === 'Matricula') return monthInPeriod(getDeliveryMonth(r));
    return false;
  };
  // Retails realizados: estado "Retail" posicionado no mês por getDeliveryMonth
  // (MÊS1 é a autoridade, 298 é o recurso), igual ao segmento "Retail" das barras.
  const isRetailNoPeriodo = (r: ControlRecord) =>
    isRetailType(r.type) && r.status === 'Retail' && monthInPeriod(getDeliveryMonth(r));
  // Previsão de retails = Retail já feito + Carteira/Matrícula previstas no mês.
  const isRetailPrevisto = (r: ControlRecord) =>
    isRetailType(r.type) && ['Retail', 'Carteira', 'Matricula'].includes(r.status)
    && monthInPeriod(getDeliveryMonth(r));

  const faturas = control.filter(r => inPeriod(r.dfat)).length;                                  // todos (inclui VP)
  const retailsAjuste = ajusteRetails(selectedMonthKeys);
  const retails = control.filter(isRetailNoPeriodo).length + retailsAjuste;  // inclui ajustes excecionais
  const faturasPrevisao = control.filter(inPrevisao).length;                                     // todos (inclui VP)
  const retailsPrevisao = control.filter(isRetailPrevisto).length;                               // só VN/VD/RMK

  // Faturas vs objetivo Caetano; Retails vs objetivo BMW.
  const pct = (v: number, t: number) => (t ? Math.round((v / t) * 100) : 0);
  // QoR e BEV: o mesmo funcionamento do gauge de retails, só com as viaturas
  // marcadas (QOR / BEV = 1), contra o objetivo mensal de cada um. Sem o ajuste
  // excecional de retails, que não é de nenhuma das duas.
  const flag = (campo: 'qor' | 'bev'): GaugeFlag => {
    const marcado = (r: ControlRecord) => r[campo] === 1;
    const atual = control.filter(r => marcado(r) && isRetailNoPeriodo(r)).length;
    const previsao = control.filter(r => marcado(r) && isRetailPrevisto(r)).length;
    const target = matchingObj.reduce((s, o) => s + (o[campo] ?? 0), 0);
    return { atual, previsao, target, pct: pct(atual, target), prevPct: pct(previsao, target) };
  };
  return {
    qor: flag('qor'), bev: flag('bev'),
    faturas, retails, retailsAjuste, faturasPrevisao, retailsPrevisao, targetCaetano, targetBMW,
    faturasPct: pct(faturas, targetCaetano), retailsPct: pct(retails, targetBMW),
    faturasPrevPct: pct(faturasPrevisao, targetCaetano), retailsPrevPct: pct(retailsPrevisao, targetBMW),
  };
}


/* ── Quadro mensal de objetivos (Negócio VN) ───────────────────────────────────
 * A leitura do Excel de objetivos: uma coluna por mês do período e o total.
 * Cada mês usa exatamente as contas dos gauges (calcRealizacao com esse mês),
 * por isso o total bate sempre com os gauges do período.
 * - 110%: arredondado para cima (como o "110%" do gauge de retails). No total
 *   é 110% do objetivo do período, não a soma dos 110% mensais.
 * - NF/298: faturas (inclui VP, como o gauge) a dividir pelos retails já feitos.
 * - Retails, QoR e BEV mostram a PREVISÃO de fecho (dez/2026, pedido do João): o que já é retail
 *   mais a carteira/matrícula prevista entregar no mês, como a previsão dos gauges (sem o ajuste
 *   excecional). Serve para decidir antes de o mês fechar; num mês fechado é igual ao real.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface LinhaQuadro {
  /** 'AAAA/MM', ou 'total'. */
  mes: string;
  objOrc: number; objBmw: number; bmw110: number;
  /** Previsão de fecho de retails (feito + previsto entregar no mês). */
  prev: number; prevPct: number | null; deltaBmw: number; delta110: number;
  nf: number; nfPor298: number | null;
  qorObj: number; qorPrev: number; qorPct: number | null;
  bevObj: number; bev110: number; bevPrev: number; bevPct: number | null;
}

const racio = (v: number, t: number) => (t ? v / t : null);
const c110 = (t: number) => Math.ceil(Math.round(t * 1.1 * 1000) / 1000);

function linha(mes: string, r: Realizacao): LinhaQuadro {
  const bmw110 = c110(r.targetBMW);
  return {
    mes,
    objOrc: r.targetCaetano, objBmw: r.targetBMW, bmw110,
    prev: r.retailsPrevisao, prevPct: racio(r.retailsPrevisao, r.targetBMW),
    deltaBmw: r.retailsPrevisao - r.targetBMW, delta110: r.retailsPrevisao - bmw110,
    nf: r.faturas, nfPor298: racio(r.faturas, r.retails),
    qorObj: r.qor.target, qorPrev: r.qor.previsao, qorPct: racio(r.qor.previsao, r.qor.target),
    bevObj: r.bev.target, bev110: c110(r.bev.target), bevPrev: r.bev.previsao, bevPct: racio(r.bev.previsao, r.bev.target),
  };
}

/** Uma linha por mês (ordenados) e a linha de total do conjunto. */
export function quadroMensal(
  control: ControlRecord[],
  objetivos: Pick<ObjetivoTotal, 'mes' | 'orcado' | 'range2' | 'qor' | 'bev'>[],
  meses: string[],
): { meses: LinhaQuadro[]; total: LinhaQuadro } {
  const ordenados = [...meses].sort();
  return {
    meses: ordenados.map(m => linha(m, calcRealizacao(control, objetivos, new Set([m])))),
    total: linha('total', calcRealizacao(control, objetivos, new Set(ordenados))),
  };
}
