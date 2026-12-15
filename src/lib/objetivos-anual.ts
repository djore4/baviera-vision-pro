import type { ControlRecord, ObjetivoResp, ObjetivoTotal } from '@/types/data';
import { AJUSTES_RETAILS, getDeliveryMonth, isRetailType } from '@/lib/viaturas';

/* Perspetiva anual dos objetivos VN: por mês, os objetivos (GSC/Caetano, BMW, QoR, BEV e
 * a soma dos vendedores) e os retails reais (totais e com a marca QoR / BEV). Os retails contam como no gauge da WIP VN:
 * viaturas VN/VD/RMK em estado Retail, no mês dado por getDeliveryMonth. */

export interface LinhaAnual {
  mes: number;                 // 1–12
  key: string;                 // AAAA/MM
  gsc: number;                 // orçamento Caetano
  bmw: number;                 // objetivo BMW
  vendedores: number;          // soma dos objetivos dos vendedores (negócios)
  retails: number;             // retails reais
  futuro: boolean;             // mês ainda por começar: sem real nem % de cumprimento
  pctGsc: number | null;       // retails / GSC (null sem objetivo ou futuro)
  pctBmw: number | null;       // retails / BMW
  qor: number;                 // objetivo QoR
  bev: number;                 // objetivo BEV
  retailsQor: number;          // retails reais com QoR
  retailsBev: number;          // retails reais com BEV
  pctQor: number | null;       // retails QoR / objetivo QoR
  pctBev: number | null;       // retails BEV / objetivo BEV
}

export interface Anual {
  linhas: LinhaAnual[];
  total: Omit<LinhaAnual, 'mes' | 'key' | 'futuro'>;
}

export const monthKey = (ano: number, mes: number) => `${ano}/${String(mes).padStart(2, '0')}`;

/** Normaliza chaves de mês ('2026/9' e '2026/09' são o mesmo mês). */
const normKey = (k: string) => {
  const m = k.match(/^(\d{4})\/(\d{1,2})$/);
  return m ? monthKey(Number(m[1]), Number(m[2])) : k;
};

export function retailsPorMes(control: ControlRecord[], marca?: 'qor' | 'bev'): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of control) {
    if (r.status !== 'Retail' || !isRetailType(r.type)) continue;
    if (marca && r[marca] !== 1) continue;
    const k = normKey(getDeliveryMonth(r));
    if (k) out[k] = (out[k] ?? 0) + 1;
  }
  // Ajustes excecionais (ex.: dezembro de 2026 arranca em -1, problema num certificado de entrega).
  // Não se aplicam às contagens QoR/BEV.
  if (!marca) for (const [k, d] of Object.entries(AJUSTES_RETAILS)) out[k] = (out[k] ?? 0) + d;
  return out;
}

const pct = (real: number, objetivo: number): number | null =>
  objetivo > 0 ? Math.round((real / objetivo) * 100) : null;

export function buildAnual(
  ano: number,
  totais: ObjetivoTotal[],
  porResp: ObjetivoResp[],
  control: ControlRecord[],
  hoje: Date = new Date(),
): Anual {
  const reais = retailsPorMes(control);
  const reaisQor = retailsPorMes(control, 'qor');
  const reaisBev = retailsPorMes(control, 'bev');
  const gsc: Record<string, number> = {};
  const bmw: Record<string, number> = {};
  const qor: Record<string, number> = {};
  const bev: Record<string, number> = {};
  totais.forEach(t => {
    const k = normKey(t.mes);
    gsc[k] = (gsc[k] ?? 0) + t.orcado; bmw[k] = (bmw[k] ?? 0) + t.range2;
    qor[k] = (qor[k] ?? 0) + (t.qor ?? 0); bev[k] = (bev[k] ?? 0) + (t.bev ?? 0);
  });
  const vend: Record<string, number> = {};
  porResp.forEach(o => { const k = normKey(o.mes); vend[k] = (vend[k] ?? 0) + o.objetivo; });

  const inicioProximoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1).getTime();
  const linhas: LinhaAnual[] = Array.from({ length: 12 }, (_, i) => {
    const mes = i + 1;
    const key = monthKey(ano, mes);
    const futuro = new Date(ano, i, 1).getTime() >= inicioProximoMes;
    const retails = futuro ? 0 : (reais[key] ?? 0);
    const retailsQor = futuro ? 0 : (reaisQor[key] ?? 0);
    const retailsBev = futuro ? 0 : (reaisBev[key] ?? 0);
    return {
      mes, key, futuro, retails, retailsQor, retailsBev,
      qor: qor[key] ?? 0, bev: bev[key] ?? 0,
      pctQor: futuro ? null : pct(retailsQor, qor[key] ?? 0),
      pctBev: futuro ? null : pct(retailsBev, bev[key] ?? 0),
      gsc: gsc[key] ?? 0, bmw: bmw[key] ?? 0, vendedores: vend[key] ?? 0,
      pctGsc: futuro ? null : pct(retails, gsc[key] ?? 0),
      pctBmw: futuro ? null : pct(retails, bmw[key] ?? 0),
    };
  });

  const soma = (f: (l: LinhaAnual) => number) => linhas.reduce((s, l) => s + f(l), 0);
  const t = {
    gsc: soma(l => l.gsc), bmw: soma(l => l.bmw), vendedores: soma(l => l.vendedores), retails: soma(l => l.retails),
    qor: soma(l => l.qor), bev: soma(l => l.bev), retailsQor: soma(l => l.retailsQor), retailsBev: soma(l => l.retailsBev),
  };
  return {
    linhas,
    total: {
      ...t, pctGsc: pct(t.retails, t.gsc), pctBmw: pct(t.retails, t.bmw),
      pctQor: pct(t.retailsQor, t.qor), pctBev: pct(t.retailsBev, t.bev),
    },
  };
}
