import { describe, expect, it } from 'vitest';
import type { ControlRecord } from '@/types/data';
import { linhasSemBizagi, ordenarBizagi, porResponsavel, semBizagi, urgenciaBizagi } from '@/lib/bizagi';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: 'Carteira', neg: new Date(2026, 11, 1), mes1: '', resp: 'BR', cliente: 'Cliente', type: '', biz: '', enc: '123',
  chas: '', mat: '', model: 'X1', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, mpa: 0, gkl: 0, csc: 0, ret: 0, fin: '',
  week198: '', dmat: null, date298: null, dfat: null, obs: '', ...over,
});

describe('Bizagi: quem entra', () => {
  it('só negócios com data de fecho e sem número Bizagi', () => {
    expect(semBizagi(rec({}))).toBe(true);
    expect(semBizagi(rec({ neg: null }))).toBe(false);
    expect(semBizagi(rec({ biz: '12345' }))).toBe(false);
    expect(semBizagi(rec({ biz: '   ' }))).toBe(true);
  });

  it('mesmos cortes do Diário: antes de 2026 e o resp excluído ficam de fora', () => {
    expect(semBizagi(rec({ neg: new Date(2025, 11, 31) }))).toBe(false);
    expect(semBizagi(rec({ resp: 'JD' }))).toBe(false);
  });
});

describe('Bizagi: urgência e ordem', () => {
  it('aviso a partir de 15 dias, atrasado a partir de 30', () => {
    expect(urgenciaBizagi(0)).toBe('recente');
    expect(urgenciaBizagi(14)).toBe('recente');
    expect(urgenciaBizagi(15)).toBe('aviso');
    expect(urgenciaBizagi(30)).toBe('atrasado');
  });

  it('conta os dias desde o fecho e põe o mais antigo primeiro', () => {
    const hoje = new Date(2026, 11, 15, 18, 0);
    const l = linhasSemBizagi([
      rec({ enc: 'a', neg: new Date(2026, 11, 15) }),
      rec({ enc: 'b', neg: new Date(2026, 10, 1) }),
      rec({ enc: 'c', biz: '9' }),
    ], hoje);
    expect(l.map(x => [x.r.enc, x.dias, x.urgencia])).toEqual([['b', 44, 'atrasado'], ['a', 0, 'recente']]);
  });

  it('conta por responsável e por antiguidade, do pior para o melhor', () => {
    const hoje = new Date(2026, 11, 15);
    const l = linhasSemBizagi([
      rec({ resp: 'PM', neg: new Date(2026, 11, 10) }), rec({ resp: 'PM', neg: new Date(2026, 10, 1) }),
      rec({ resp: 'BR', neg: new Date(2026, 10, 25) }),
      rec({ resp: 'NC', neg: new Date(2026, 10, 1) }),
    ], hoje);
    expect(porResponsavel(l)).toEqual([
      { resp: 'PM', n: 2, recente: 1, aviso: 0, atrasado: 1 },
      { resp: 'NC', n: 1, recente: 0, aviso: 0, atrasado: 1 }, // empate em n: mais antigos primeiro
      { resp: 'BR', n: 1, recente: 0, aviso: 1, atrasado: 0 },
    ]);
  });
});

describe('Bizagi: ordenar a tabela', () => {
  const hoje = new Date(2026, 11, 18);
  const linhas = linhasSemBizagi([
    rec({ cliente: 'Bruno', enc: '100', neg: new Date(2026, 11, 10) }),
    rec({ cliente: '', enc: '9', neg: new Date(2026, 10, 1) }),
    rec({ cliente: 'álvaro', enc: '', neg: new Date(2026, 11, 17) }),
  ], hoje);
  const nomes = (l: typeof linhas) => l.map(x => x.r.cliente);

  it('texto sem acentos nem maiúsculas a contar; vazios no fim nos dois sentidos', () => {
    expect(nomes(ordenarBizagi(linhas, 'cliente', 'asc'))).toEqual(['álvaro', 'Bruno', '']);
    expect(nomes(ordenarBizagi(linhas, 'cliente', 'desc'))).toEqual(['Bruno', 'álvaro', '']);
  });

  it('ENC como número; data de fecho e antiguidade em sentidos opostos', () => {
    expect(ordenarBizagi(linhas, 'enc', 'asc').map(x => x.r.enc)).toEqual(['9', '100', '']);
    expect(nomes(ordenarBizagi(linhas, 'neg', 'asc'))).toEqual(nomes(ordenarBizagi(linhas, 'dias', 'desc')));
    expect(nomes(ordenarBizagi(linhas, 'dias', 'desc'))).toEqual(['', 'Bruno', 'álvaro']);
  });

  it('não altera a lista original', () => {
    const antes = nomes(linhas);
    ordenarBizagi(linhas, 'cliente', 'asc');
    expect(nomes(linhas)).toEqual(antes);
  });
});
