import { describe, it, expect } from 'vitest';
import { quadroMensal } from '@/lib/realizacao';
import type { ControlRecord } from '@/types/data';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: 'Retail', neg: null, mes1: '', resp: 'AB', cliente: '', type: 'VN', biz: '', enc: '',
  chas: '', mat: '', model: 'X1', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0,
  csc: 0, ret: 0, fin: '', week198: '', dmat: null, date298: null, dfat: null, obs: '', ...over,
});

/** n retails no mês (os primeiros `qor` QoR e `bev` BEV) e `nf` faturas. */
function mes(k: string, n: number, nf: number, qor: number, bev: number): ControlRecord[] {
  const [y, m] = k.split('/').map(Number);
  const out = Array.from({ length: n }, (_, i) => rec({ mes1: k, qor: i < qor ? 1 : 0, bev: i < bev ? 1 : 0 }));
  for (let i = 0; i < nf; i++) out.push(rec({ status: 'Anulado', type: 'VP', dfat: new Date(y, m - 1, 10) }));
  return out;
}

// O quadro do Excel de 2025 Q2 (abril a junho).
const CONTROL = [...mes('2025/04', 36, 47, 9, 22), ...mes('2025/05', 40, 39, 15, 12), ...mes('2025/06', 37, 33, 4, 26)];
const OBJ = [
  { mes: '2025/04', orcado: 35, range2: 32, qor: 8, bev: 15 },
  { mes: '2025/05', orcado: 35, range2: 36, qor: 6, bev: 11 },
  { mes: '2025/06', orcado: 37, range2: 36, qor: 5, bev: 22 },
];

describe('quadroMensal', () => {
  const q = quadroMensal(CONTROL, OBJ, ['2025/06', '2025/04', '2025/05']);

  it('uma coluna por mês, ordenada', () => {
    expect(q.meses.map(m => m.mes)).toEqual(['2025/04', '2025/05', '2025/06']);
  });

  it('bate com o Excel mês a mês', () => {
    const [abr, mai, jun] = q.meses;
    expect([abr.bmw110, mai.bmw110, jun.bmw110]).toEqual([36, 40, 40]);
    expect([abr.prev, mai.prev, jun.prev]).toEqual([36, 40, 37]);
    expect(abr.prevPct).toBeCloseTo(1.125);
    expect([abr.deltaBmw, mai.deltaBmw, jun.deltaBmw]).toEqual([4, 4, 1]);
    expect([abr.delta110, mai.delta110, jun.delta110]).toEqual([0, 0, -3]);
    expect(abr.nfPor298).toBeCloseTo(1.31, 2);
    expect(jun.nfPor298).toBeCloseTo(0.89, 2);
    expect([abr.qorPct, mai.qorPct, jun.qorPct].map(v => Math.round(v! * 100))).toEqual([113, 250, 80]);
    expect([abr.bev110, mai.bev110, jun.bev110]).toEqual([17, 13, 25]);
  });

  it('total do trimestre', () => {
    const t = q.total;
    expect([t.objOrc, t.objBmw, t.bmw110, t.prev]).toEqual([107, 104, 115, 113]);
    expect(t.prevPct).toBeCloseTo(1.087, 3);
    expect([t.deltaBmw, t.delta110]).toEqual([9, -2]);
    expect(t.nf).toBe(119);
    expect(t.nfPor298).toBeCloseTo(1.05, 2);
    expect([t.qorObj, t.qorPrev, Math.round(t.qorPct! * 100)]).toEqual([19, 28, 147]);
    expect([t.bevObj, t.bevPrev, Math.round(t.bevPct! * 100)]).toEqual([48, 60, 125]);
  });

  it('sem objetivo, a percentagem fica vazia em vez de dividir por zero', () => {
    const v = quadroMensal(CONTROL, [], ['2025/04']).meses[0];
    expect(v.prevPct).toBeNull();
    expect(v.qorPct).toBeNull();
  });

  it('mostra a previsão de fecho: carteira e matrícula previstas no mês somam aos retails feitos', () => {
    const extra = [
      rec({ status: 'Carteira', mes1: '2025/04', qor: 1 }),
      rec({ status: 'Matricula', mes1: '2025/04', bev: 1 }),
      rec({ status: 'Carteira', mes1: '2025/04', type: 'VP' }),   // VP não conta para retails
    ];
    const abr = quadroMensal([...CONTROL, ...extra], OBJ, ['2025/04']).meses[0];
    expect(abr.prev).toBe(38);
    expect([abr.deltaBmw, abr.delta110]).toEqual([6, 2]);
    expect([abr.qorPrev, abr.bevPrev]).toEqual([10, 23]);
    expect(abr.nfPor298).toBeCloseTo(47 / 36, 2);                 // NF/298 continua sobre os retails feitos
  });
});
