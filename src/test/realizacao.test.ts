import { describe, it, expect } from 'vitest';
import { calcRealizacao } from '@/lib/realizacao';
import type { ControlRecord } from '@/types/data';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: 'Retail', neg: null, mes1: '2026/10', resp: 'BR', cliente: '', type: 'VN', biz: '', enc: '', chas: '', mat: '',
  model: '', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, mpa: 0, gkl: 0, csc: 0, ret: 0, fin: '', week198: '',
  dmat: null, date298: null, dfat: null, obs: '', ...over,
});
const OUT = new Set(['2026/10']);
const obj = [{ mes: '2026/10', orcado: 10, range2: 8, qor: 4, bev: 2 }];

describe('calcRealizacao: QoR e BEV', () => {
  const control = [
    rec({ qor: 1, bev: 1 }),                       // retail QoR e BEV
    rec({ qor: 1 }),                               // retail QoR
    rec({ type: 'VP', qor: 1 }),                   // VP não conta para retails
    rec({ status: 'Matricula', bev: 1 }),          // previsão BEV
    rec({ qor: 1, mes1: '2026/11' }),              // fora do período
  ];
  const r = calcRealizacao(control, obj, OUT);

  it('o mesmo funcionamento do gauge de retails, só com as viaturas marcadas', () => {
    expect(r.qor).toEqual({ atual: 2, previsao: 2, target: 4, pct: 50, prevPct: 50 });
    expect(r.bev).toEqual({ atual: 1, previsao: 2, target: 2, pct: 50, prevPct: 100 });
  });

  it('sem objetivo QoR/BEV dá 0%', () => {
    const s = calcRealizacao(control, [{ mes: '2026/10', orcado: 10, range2: 8 }], OUT);
    expect(s.qor).toMatchObject({ target: 0, pct: 0 });
  });
});
