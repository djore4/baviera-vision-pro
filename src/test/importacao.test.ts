import { describe, it, expect } from 'vitest';
import { analisarSnapshot, analisarUpsert } from '@/lib/importacao';

const linhas = (n: number, prefixo = 'M') => Array.from({ length: n }, (_, i) => ({ k: `${prefixo}${i}` }));
const chave = (r: { k: string }) => r.k;

describe('analisarSnapshot (substitui)', () => {
  it('calcula o saldo e a variação', () => {
    const a = analisarSnapshot(100, linhas(110), chave);
    expect(a).toMatchObject({ atuais: 100, novas: 110, saldo: 10, quedaSuspeita: false, vazio: false });
    expect(a.variacao).toBeCloseTo(0.1);
  });
  it('queda de mais de 30 % é suspeita; exatamente 30 % ainda não', () => {
    expect(analisarSnapshot(100, linhas(69), chave).quedaSuspeita).toBe(true);
    expect(analisarSnapshot(100, linhas(70), chave).quedaSuspeita).toBe(false);
  });
  it('em tabelas pequenas a oscilação é normal', () => {
    expect(analisarSnapshot(5, linhas(1), chave).quedaSuspeita).toBe(false);
  });
  it('ficheiro vazio sobre uma tabela com dados é assinalado', () => {
    const a = analisarSnapshot(50, [], chave);
    expect(a.vazio).toBe(true);
    expect(a.quedaSuspeita).toBe(true);
  });
  it('sem linhas atuais não há variação', () => {
    expect(analisarSnapshot(0, linhas(4), chave).variacao).toBeNull();
  });
  it('deteta chaves repetidas e linhas sem chave', () => {
    const a = analisarSnapshot(0, [{ k: 'A' }, { k: 'A' }, { k: 'A' }, { k: 'B' }, { k: ' ' }], chave);
    expect(a.duplicados).toEqual([{ chave: 'A', vezes: 3 }]);
    expect(a.semChave).toBe(1);
  });
});

describe('analisarUpsert (acrescenta/atualiza)', () => {
  const existentes = new Set(['1', '2', '3']);
  it('separa novos, atualizados e os que ficam de fora do ficheiro', () => {
    const a = analisarUpsert(existentes, [{ k: '2' }, { k: '3' }, { k: '9' }], chave);
    expect(a).toMatchObject({ linhas: 3, novos: 1, atualizados: 2, ausentes: 1, existentes: 3, vazio: false });
  });
  it('contratos repetidos no ficheiro contam uma vez e são avisados', () => {
    const a = analisarUpsert(existentes, [{ k: '9' }, { k: '9' }], chave);
    expect(a.novos).toBe(1);
    expect(a.duplicados).toEqual([{ chave: '9', vezes: 2 }]);
  });
  it('ficheiro vazio', () => {
    expect(analisarUpsert(existentes, [], chave).vazio).toBe(true);
  });
});
