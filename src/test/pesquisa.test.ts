import { describe, it, expect } from 'vitest';
import type { ControlRecord } from '@/types/data';
import type { EotContract } from '@/lib/eot';
import { candidatosEot, candidatosVn, compacto, pesquisar, type Candidato } from '@/lib/pesquisa';

const vn = (o: Partial<ControlRecord>): ControlRecord => ({
  id: 'x', status: 'Carteira', neg: null, mes1: '', resp: 'AB', cliente: 'Cliente', type: 'VN', biz: '', enc: '', chas: '',
  mat: '', model: 'X1', version: 'sDrive', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, csc: 0, ret: 0, fin: '', week198: '',
  dmat: null, date298: null, dfat: null, obs: '', matPedidaEm: null, ...o,
});

describe('normalização', () => {
  it('compacto ignora hífens, espaços, acentos e maiúsculas', () => {
    expect(compacto('12-AB-34')).toBe('12ab34');
    expect(compacto(' Ação 12 ')).toBe('acao12');
  });
});

describe('pesquisar', () => {
  const cands: Candidato[] = [
    ...candidatosVn([
      vn({ id: 'a', mat: '12-AB-34', cliente: 'Maria Souza', chas: 'WBA11111', enc: 'E100', biz: 'BZ-9' }),
      vn({ id: 'b', mat: '99-ZZ-00', cliente: 'João Pereira', chas: 'WBA22222' }),
      vn({ id: 'c', status: 'Retail', cliente: 'Ana Maria Lopes', mat: '55-CC-66' }),
    ]),
    ...candidatosEot([{ contrato: '7001', cliente: 'Construções Silva', matricula: '12-AB-35', marca: 'BMW', modelo: 'X3', data_fim: '2026-12-01', vendedor: 'JD' } as EotContract]),
  ];

  it('menos de 2 caracteres não pesquisa', () => {
    expect(pesquisar('1', cands)).toEqual([]);
    expect(pesquisar('  ', cands)).toEqual([]);
  });
  it('encontra a matrícula escrita sem hífens', () => {
    const g = pesquisar('12ab34', cands);
    expect(g).toHaveLength(1);
    expect(g[0].fonte).toBe('vn');
    expect(g[0].itens[0].recordId).toBe('a');
  });
  it('encontra por chassis, encomenda e Bizagi', () => {
    expect(pesquisar('wba22222', cands)[0].itens[0].recordId).toBe('b');
    expect(pesquisar('e100', cands)[0].itens[0].recordId).toBe('a');
    expect(pesquisar('bz9', cands)[0].itens[0].recordId).toBe('a');
  });
  it('ignora acentos e maiúsculas no nome; todos os termos têm de aparecer', () => {
    expect(pesquisar('JOAO pereira', cands)[0].itens.map(i => i.recordId)).toEqual(['b']);
    expect(pesquisar('maria souza', cands)[0].itens.map(i => i.recordId)).toEqual(['a']);
  });
  it('agrupa por fonte e põe a correspondência por identificador à frente da de texto', () => {
    const g = pesquisar('maria', cands);
    expect(g[0].itens).toHaveLength(2);
    const porId = pesquisar('12ab', cands);
    expect(porId.map(x => x.fonte)).toEqual(['vn', 'eot']);
  });
  it('encontra um contrato EoT pelo número', () => {
    const g = pesquisar('7001', cands);
    expect(g[0].fonte).toBe('eot');
    expect(g[0].itens[0].tabs).toEqual(['end-of-term']);
  });
  it('limita os itens por fonte mas diz o total', () => {
    const muitos = candidatosVn(Array.from({ length: 20 }, (_, i) => vn({ id: `r${i}`, cliente: 'Cliente Repetido' })));
    const g = pesquisar('repetido', muitos, 6);
    expect(g[0].itens).toHaveLength(6);
    expect(g[0].total).toBe(20);
  });
  it('um registo Retail abre primeiro o tab Retails; os restantes a Carteira', () => {
    expect(candidatosVn([vn({ status: 'Retail' })])[0].tabs[0]).toBe('retails');
    expect(candidatosVn([vn({ status: 'Carteira' })])[0].tabs[0]).toBe('carteira');
  });
});
