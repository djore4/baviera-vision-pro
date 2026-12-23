import { describe, it, expect } from 'vitest';
import type { ControlRecord } from '@/types/data';
import {
  carteiraNoInicio, carteiraPorMes, isEmCarteira, isEntregue, isHerdado, monthRange, nextMonth, ponte, previsaoCarteira, primeiroMesNegocio,
} from '@/lib/negocio-vn';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: '', neg: null, mes1: '', resp: '', cliente: '', type: 'VN', biz: '', enc: '',
  chas: '', mat: '', model: '', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0,
  csc: 0, ret: 0, fin: '', week198: '', dmat: null, date298: null,
  dfat: null, obs: '', ...over,
});
const d = (iso: string) => new Date(`${iso}T12:00:00`);

describe('meses', () => {
  it('avança o ano em dezembro', () => {
    expect(nextMonth('2026/12')).toBe('2027/01');
    expect(monthRange('2026/11', '2027/02')).toEqual(['2026/11', '2026/12', '2027/01', '2027/02']);
  });
});

describe('definições', () => {
  it('herdado: no universo e sem data de negócio', () => {
    expect(isHerdado(rec({ status: 'Carteira' }))).toBe(true);
    expect(isHerdado(rec({ status: 'Carteira', neg: d('2026-07-03') }))).toBe(false);
    expect(isHerdado(rec({ status: 'Quente' }))).toBe(false);
  });

  it('VP faturado em Matrícula conta como entregue, não como carteira', () => {
    const vp = rec({ status: 'Matricula', type: 'VP', dfat: d('2026-09-02'), mes1: '2026/09' });
    expect(isEntregue(vp)).toBe(true);
    expect(isEmCarteira(vp)).toBe(false);
    expect(isEmCarteira(rec({ status: 'Matricula', type: 'VP' }))).toBe(true);
  });
});

describe('ponte da carteira', () => {
  const records = [
    rec({ status: 'Retail', mes1: '2026/07' }),                               // herdado entregue em jul
    rec({ status: 'Carteira', mes1: '2027/01' }),                             // herdado ainda em carteira
    rec({ status: 'Retail', neg: d('2026-07-10'), mes1: '2026/08' }),         // entra jul, sai ago
    rec({ status: 'Carteira', neg: d('2026-08-05'), mes1: '2027/02' }),       // entra ago
    rec({ status: 'Matricula', type: 'VP', neg: d('2026-08-20'), dfat: d('2026-08-28'), mes1: '2026/08' }), // entra e sai ago
    rec({ status: 'Frio', neg: d('2026-08-01') }),                            // funil: fora
  ];

  it('começa no primeiro mês com data de negócio', () => {
    expect(primeiroMesNegocio(records)).toBe('2026/07');
  });

  it('herdados são saldo inicial; a ponte fecha mês a mês', () => {
    const jul = ponte(records, ['2026/07']);
    expect(jul).toEqual({ inicio: 2, entradas: 1, entregas: 1, entregasHerdadas: 1, fim: 2 });
    const ago = ponte(records, ['2026/08']);
    expect(ago).toEqual({ inicio: 2, entradas: 2, entregas: 2, entregasHerdadas: 0, fim: 2 });
    for (const p of [jul, ago]) expect(p.inicio + p.entradas - p.entregas).toBe(p.fim);
  });

  it('vários meses: início do primeiro, fim do último', () => {
    expect(ponte(records, ['2026/07', '2026/08'])).toEqual({ inicio: 2, entradas: 3, entregas: 3, entregasHerdadas: 1, fim: 2 });
    expect(carteiraNoInicio(records, '2026/09')).toBe(2);
  });

  it('carteira por mês de entrega separa os herdados', () => {
    expect(carteiraPorMes(records)).toEqual([
      { mes: '2027/01', carteira: 0, matricula: 0, herdados: 1 },
      { mes: '2027/02', carteira: 1, matricula: 0, herdados: 0 },
    ]);
  });
});

describe('carteira no dia 1 de cada mês', () => {
  it('reconstrói a partir do 1.º mês com data de negócio, até ao mês atual', async () => {
    const { carteiraDia1 } = await import('@/lib/negocio-vn');
    const recs = [
      rec({ status: 'Carteira', mes1: '2027/02' }),                                // herdado, sempre em carteira
      rec({ status: 'Retail', neg: d('2026-10-05'), mes1: '2026/11' }),            // entra out, sai nov
      rec({ status: 'Carteira', neg: d('2026-11-20'), mes1: '2027/01' }),          // entra nov
    ];
    expect(carteiraDia1(recs, d('2026-12-15'), 12)).toEqual([
      { mes: '2026/10', valor: 1 }, { mes: '2026/11', valor: 2 }, { mes: '2026/12', valor: 2 },
    ]);
    expect(carteiraDia1(recs, d('2026-12-15'), 2).map(p => p.mes)).toEqual(['2026/11', '2026/12']);
  });
});

describe('previsão da carteira a dia 1 do mês seguinte', () => {
  const hoje = d('2026-12-15');
  const recs = [
    rec({ status: 'Carteira', mes1: '2027/02' }),                              // herdado, fica
    rec({ status: 'Retail', neg: d('2026-11-05'), mes1: '2026/12' }),          // já entregue em dez
    rec({ status: 'Matricula', neg: d('2026-11-06'), mes1: '2026/12' }),       // por entregar em dez
    rec({ status: 'Carteira', neg: d('2026-10-06'), mes1: '2026/11' }),        // atrasado, por entregar
    rec({ status: 'Carteira', neg: d('2026-12-03'), mes1: '2027/01' }),        // entrou em dez, fica
    rec({ status: 'Carteira', neg: d('2026-12-04'), mes1: '2026/12' }),        // entrou em dez, sai em dez
    rec({ status: 'Carteira', neg: d('2026-11-07') }),                         // sem mês de entrega: fica
  ];

  it('início + entradas − entregues − por entregar + novos', () => {
    expect(previsaoCarteira(recs, hoje)).toEqual({
      mes: '2027/01', valor: 4, inicio: 5, entradas: 2, entregas: 1, porEntregar: 3, atrasados: 1,
      novos: 1, // (3 em nov + 1 em out) / 2 meses com registo × 16/31 dias = 1,03
    });
  });

  it('novos: média de 3 meses, proporcional aos dias que faltam, sem os entregues no próprio mês', () => {
    const fecho = (mes: string, n: number, over: Partial<ControlRecord>) =>
      Array.from({ length: n }, () => rec({ status: 'Carteira', neg: d(`${mes}-10`), mes1: '2027/03', ...over }));
    const hist = [
      ...fecho('2026-08', 50, {}), // fora dos 3 meses
      ...fecho('2026-09', 10, {}), ...fecho('2026-10', 20, {}), ...fecho('2026-11', 30, {}),
      ...fecho('2026-11', 40, { status: 'Retail', mes1: '2026/11' }), // fechado e entregue em nov
      ...fecho('2026-11', 1, { status: 'Retail', mes1: '2026/12' }),  // ficou em carteira a 1 dez
    ];
    expect(previsaoCarteira(hist, d('2026-12-01')).novos).toBe(20); // 61/3 × 30/31
    expect(previsaoCarteira(hist, d('2026-12-16')).novos).toBe(10); // 61/3 × 15/31
    expect(previsaoCarteira(hist, d('2026-12-31')).novos).toBe(0);
    expect(previsaoCarteira([], d('2026-12-01')).novos).toBe(0);
  });
});
