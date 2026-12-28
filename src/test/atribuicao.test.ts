import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import {
  afetar, equilibrio, montarLote, propor, proporDiferente, proximoPeriodo, rondasAnteriores, somaDiasIso, textoEquipa,
  type Regra, type Ronda, type ViaturaParque,
} from '@/lib/atribuicao';
import type { Reserva } from '@/lib/agenda';

const via = (chassis: string, modelo: string, versao: string, pvb: number, over: Partial<ViaturaParque> = {}): ViaturaParque => ({
  chassis, modelo, versao, matricula: 'AA00BB', tipologia: ['ICE'], local: ['Aveiro'], marca: 'BMW',
  estado_negocio: 'VD', reserva_expira: null, inputs: { pvb }, ...over,
});
const REGRAS: Regra[] = [{ id: '1', tipo: 'modelo', valor: 'Série 7' }, { id: '2', tipo: 'tipologia', valor: 'M' }];
const lote = (vs: ViaturaParque[], regras = REGRAS, exc = {}, res: Reserva[] = []) =>
  montarLote(vs, regras, exc, res, '2027-01-04', '2027-01-17');
const reserva = (o: Partial<Reserva>) => ({ chassis: 'A', tipo: 'cliente', responsavel_nome: 'Nuno', fim: null, ...o }) as Reserva;

describe('atribuição: lote', () => {
  it('Série 7 e M ficam de fora; a exceção da viatura prevalece nos dois sentidos', () => {
    const vs = [via('A', 'Série 7', 'i7 50e', 100000), via('B', 'X2', 'M35i xDrive', 50000, { tipologia: ['M'] }), via('C', 'X1', '25e', 40000)];
    const est = (exc = {}) => Object.fromEntries(lote(vs, REGRAS, exc).map(v => [v.chassis, v.estado]));
    expect(est()).toEqual({ A: 'fora', B: 'fora', C: 'livre' });
    expect(est({ B: 'dentro', C: 'fora' })).toEqual({ A: 'fora', B: 'livre', C: 'fora' });
  });
  it('modelo compara palavras inteiras; valor máximo compara com o PVP', () => {
    const vs = [via('A', 'M', 'M2 Coupé', 60000), via('B', 'Série 2', 'M240i', 50000)];
    expect(lote(vs, [{ id: 'x', tipo: 'modelo', valor: 'M2' }]).map(v => [v.chassis, v.estado])).toEqual([['A', 'fora'], ['B', 'livre']]);
    expect(lote(vs, [{ id: 'x', tipo: 'valor_max', valor: '70000' }]).find(v => v.chassis === 'A')!.estado).toBe('fora');
  });
  it('só viaturas de Aveiro, sem motas; usadas ficam de fora até serem incluídas', () => {
    const vs = [via('A', 'X1', '', 1, { local: ['Porto'] }), via('B', 'R', '', 1, { marca: ['BMW Motorrad'] }), via('C', 'X1', '', 1, { estado_negocio: 'VU' })];
    expect(lote(vs).map(v => [v.chassis, v.estado])).toEqual([['C', 'fora']]);
    expect(lote(vs, REGRAS, { C: 'dentro' })[0].estado).toBe('livre');
  });
  it('sem preço no parque usa a mediana e assinala', () => {
    const l = lote([via('A', 'X1', '', 0), via('B', 'X1', '', 40000), via('C', 'X1', '', 60000)]);
    expect(l.find(v => v.chassis === 'A')).toMatchObject({ estimado: true, valor: 61500 });
  });
  it('só um empréstimo longo a cliente ocupa a viatura; test drive e uso interno não', () => {
    const vs = [via('A', 'X1', '', 1)];
    const e = (r: Partial<Reserva>) => lote(vs, REGRAS, {}, [reserva(r)])[0].estado;
    expect(e({ inicio: '2027-01-05T10:00:00Z', fim: '2027-01-05T12:00:00Z' })).toBe('livre');
    expect(e({ inicio: '2027-01-05T10:00:00Z', fim: '2027-01-09T12:00:00Z' })).toBe('ocupada');
    expect(e({ inicio: '2027-01-01T10:00:00Z' })).toBe('ocupada');
    expect(e({ inicio: '2027-01-01T10:00:00Z', tipo: 'interno' })).toBe('livre');
  });
});

describe('atribuição: proposta', () => {
  const VALORES = [130, 105, 99, 92, 88, 85, 80, 76, 72, 70, 66, 61, 58].map(x => x * 1000);
  const carros = VALORES.map((valor, i) => ({ chassis: `C${i}`, valor, estado: 'livre' as const }));
  const pessoas = VALORES.map((_, i) => ({ id: `P${i}` }));

  function simular(n: number, ps = pessoas, cs = carros) {
    const rondas: Ronda[] = [];
    let inicio = '2027-01-04';
    for (let k = 0; k < n; k++) {
      const p = propor(ps, cs, rondasAnteriores(rondas, inicio), inicio);
      rondas.push({
        id: String(k), inicio, fim: somaDiasIso(inicio, 13), notas: null,
        linhas: ps.map(x => ({
          pessoa_id: x.id, chassis: p[x.id], matricula: null, descricao: null, manual: false,
          valor: cs.find(c => c.chassis === p[x.id])?.valor ?? 0,
        })),
      });
      inicio = somaDiasIso(inicio, 14);
    }
    return rondas;
  }

  it('afeta pelo custo mínimo global', () => {
    expect(afetar([[4, 1, 3], [2, 0, 5], [3, 2, 2]])).toEqual([1, 0, 2]);
  });
  it('ao fim de um ano: todos com viatura, sem repetições na janela e médias próximas', () => {
    const rondas = simular(26);
    for (const r of rondas) {
      expect(new Set(r.linhas.map(l => l.chassis)).size).toBe(13);
      expect(r.linhas.every(l => l.chassis)).toBe(true);
    }
    const medias = pessoas.map(p => rondas.reduce((s, r) => s + r.linhas.find(l => l.pessoa_id === p.id)!.valor, 0) / 26);
    expect(Math.max(...medias) / Math.min(...medias)).toBeLessThan(1.1);
    rondas.forEach((r, i) => r.linhas.forEach(l => {
      expect(rondas.slice(Math.max(0, i - 6), i).some(a => a.linhas.some(x => x.pessoa_id === l.pessoa_id && x.chassis === l.chassis))).toBe(false);
    }));
  });
  it('quem teve as piores viaturas recebe a melhor a seguir', () => {
    const [r] = simular(1);
    const pior = [...r.linhas].sort((a, b) => a.valor - b.valor)[0].pessoa_id;
    expect(propor(pessoas, carros, [r], '2027-01-18')[pior]).toBe('C0');
    expect(equilibrio([r], pior).saldo).toBeLessThan(0);
  });
  it('sem viaturas para todos, ninguém fica sem viatura duas vezes seguidas', () => {
    const rondas = simular(10, pessoas, carros.slice(0, 11));
    rondas.slice(1).forEach((r, i) => {
      const sem = r.linhas.filter(l => !l.chassis).map(l => l.pessoa_id);
      expect(sem).toHaveLength(2);
      expect(rondas[i].linhas.filter(l => !l.chassis).some(l => sem.includes(l.pessoa_id))).toBe(false);
    });
  });
  it('respeita as escolhas trancadas, não usa viaturas fora do lote e o sorteio é estável', () => {
    const cs = carros.map((c, i) => (i === 1 ? { ...c, estado: 'fora' as const } : c));
    const p = propor(pessoas, cs, [], '2027-01-04', { P3: 'C0', P4: null });
    expect(p.P3).toBe('C0');
    expect(p.P4).toBeNull();
    expect(Object.values(p).filter(x => x === 'C0')).toHaveLength(1);
    expect(Object.values(p)).not.toContain('C1');
    expect(propor(pessoas, cs, [], '2027-01-04', { P3: 'C0', P4: null })).toEqual(p);
  });
  it('voltar a propor dá alternativas, sem passar à frente de quem está mais prejudicado', () => {
    const vistas = new Set<string>();
    let atual: Record<string, string | null> = {};
    let t = 0;
    for (let i = 0; i < 6; i++) {
      const r = proporDiferente(atual, t, pessoas, carros, [], '2027-01-04', {})!;
      expect(r.proposta).not.toEqual(atual);
      atual = r.proposta; t = r.tentativa;
      vistas.add(JSON.stringify(atual));
    }
    expect(vistas.size).toBeGreaterThan(3);
    // P-pior tem o saldo mais baixo por mais de 5000 €: recebe sempre a melhor viatura.
    const [r1] = simular(1);
    r1.linhas = r1.linhas.map((l, i) => ({ ...l, valor: i === 2 ? 40000 : 80000 }));
    for (let k = 0; k < 20; k++) expect(propor(pessoas, [{ chassis: 'N', valor: 200000, estado: 'livre' }, ...carros], [r1], '2027-01-18', {}, k).P2).toBe('N');
  });
  it('sem alternativa (tudo trancado) devolve null', () => {
    const p = propor(pessoas, carros, [], '2027-01-04');
    expect(proporDiferente(p, 0, pessoas, carros, [], '2027-01-04', p)).toBeNull();
  });
  it('período seguinte e texto para a equipa (sem valores)', () => {
    expect(proximoPeriodo([{ fim: '2027-01-17' }], new Date())).toEqual({ inicio: '2027-01-18', fim: '2027-01-31' });
    expect(proximoPeriodo([], new Date(2026, 11, 30))).toEqual({ inicio: '2026-12-28', fim: '2027-01-10' });
    expect(textoEquipa('2027-01-18', '2027-01-31', [{ nome: 'Nuno', viatura: 'X1 25e (AA-00-BB)' }]))
      .toBe('Viaturas de 18/01 a 31/01\n\nNuno: X1 25e (AA-00-BB)');
  });
});
