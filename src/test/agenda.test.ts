import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import {
  HORA_INI, SLOTS_DIA, analisarConflitos, ativaEm, bloqueia, duracao, estadoParque, horaNoDia, isFimDeSemana, pessoasDaAgenda, quartoDeHora, responsaveisDoLocal, segmentos,
  segundaDaSemana, slotParaData, somaDias, type Reserva, type ViaturaAgenda,
} from '@/lib/agenda';

const d = (s: string) => new Date(s); // hora local
const dias = (de: string, n: number) => Array.from({ length: n }, (_, i) => somaDias(d(de), i));

describe('agenda: geometria', () => {
  it('slots de 1h das 9h às 19h', () => {
    expect(HORA_INI).toBe(9);
    expect(SLOTS_DIA).toBe(10);
    expect(slotParaData(d('2027-01-04T15:30'), 2).getHours()).toBe(11);
  });

  it('semana começa à segunda; sábado e domingo são fim de semana', () => {
    expect(segundaDaSemana(d('2027-01-10T12:00')).getDate()).toBe(4); // domingo → segunda 4
    expect(isFimDeSemana(d('2027-01-09T12:00'))).toBe(true);
    expect(isFimDeSemana(d('2027-01-08T12:00'))).toBe(false);
  });

  it('reserva dentro do dia: um segmento com início e fim', () => {
    expect(segmentos(d('2027-01-04T09:30'), d('2027-01-04T11:00'), dias('2027-01-04', 3)))
      .toEqual([{ dia: 0, de: 0.5, ate: 2, primeiro: true, ultimo: true }]);
  });

  it('empréstimo de vários dias: corta ao horário visível de cada dia', () => {
    const s = segmentos(d('2027-01-04T17:00'), d('2027-01-06T10:00'), dias('2027-01-04', 7));
    expect(s).toEqual([
      { dia: 0, de: 8, ate: 10, primeiro: true, ultimo: false },
      { dia: 1, de: 0, ate: 10, primeiro: false, ultimo: false },
      { dia: 2, de: 0, ate: 1, primeiro: false, ultimo: true },
    ]);
  });

  it('fora do horário ou da janela não desenha', () => {
    expect(segmentos(d('2027-01-04T20:00'), d('2027-01-05T08:00'), dias('2027-01-04', 2))).toEqual([]);
    expect(segmentos(d('2027-02-01T09:00'), d('2027-02-01T10:00'), dias('2027-01-04', 7))).toEqual([]);
  });

  it('hora no dia e duração', () => {
    expect(horaNoDia(d('2027-01-04T08:59'))).toBeNull();
    expect(horaNoDia(d('2027-01-04T12:30'))).toBe(3.5);
    expect(horaNoDia(d('2027-01-04T19:00'))).toBeNull();
    expect(duracao(d('2027-01-04T09:00'), d('2027-01-05T11:30'))).toBe('1d 2h 30min');
  });
});

describe('agenda: responsáveis', () => {
  it('só os utilizadores do local, nome curto, sem repetidos, por ordem', () => {
    const r = responsaveisDoLocal([
      { nome: 'Rui Pedro Costa', email: 'RUI@x.pt', local: ['Aveiro'] },
      { nome: 'Ana Maria Lopes', email: 'ana@x.pt', local: ['Aveiro', 'Porto'] },
      { nome: 'Rui Costa', email: 'rui@x.pt', local: ['Aveiro'] },
      { nome: 'Zé Porto', email: 'ze@x.pt', local: ['Porto'] },
      { nome: 'Sem Local', email: 'sl@x.pt', local: null },
    ]);
    expect(r).toEqual([{ nome: 'Ana Lopes', email: 'ana@x.pt' }, { nome: 'Rui Costa', email: 'rui@x.pt' }]);
  });
});

describe('agenda: quem tem que carro', () => {
  const v = (chassis: string): ViaturaAgenda => ({ chassis, matricula: chassis, modelo: 'X1', versao: null });
  const r = (id: string, chassis: string, de: string, ate: string, email: string, tipo: Reserva['tipo'] = 'interno'): Reserva => ({
    id, chassis, inicio: d(de).toISOString(), fim: d(ate).toISOString(), tipo, responsavel_nome: email.split('@')[0], responsavel_email: email,
    cliente_nome: tipo === 'cliente' ? 'Cliente' : null, notas: null, created_by: null, updated_by: null, created_at: '', updated_at: '',
  });
  const ana = { nome: 'ana', email: 'ana@x.pt' };
  const rui = { nome: 'rui', email: 'rui@x.pt' };
  const ze = { nome: 'ze', email: 'ze@x.pt' };
  const t = d('2027-01-05T12:00');
  const reservas = [
    r('1', 'A', '2027-01-04T09:00', '2027-01-06T18:00', 'ana@x.pt'),           // Ana tem A agora
    r('2', 'B', '2027-01-05T11:00', '2027-01-05T13:00', 'rui@x.pt', 'cliente'), // B com cliente: Rui não "tem" carro
    r('3', 'C', '2027-01-03T09:00', '2027-01-04T18:00', 'rui@x.pt'),           // Rui largou C ontem
    r('4', 'C', '2027-01-07T09:00', '2027-01-07T18:00', 'ze@x.pt'),            // Zé recebe C quinta
  ];
  const e = estadoParque([v('A'), v('B'), v('C'), v('D')], reservas, [ana, rui, ze], t);

  it('livres: sem reserva a decorrer, com a próxima reserva; primeiro as livres mais tempo', () => {
    expect(e.ocupadas.map(o => o.viatura.chassis)).toEqual(['A', 'B']);
    expect(e.livres.map(l => [l.viatura.chassis, l.ate?.getDate() ?? null])).toEqual([['D', null], ['C', 7]]);
  });

  it('sem carro: quem não tem utilização interna a decorrer (empréstimo a cliente não conta)', () => {
    expect(e.comCarro.map(c => c.pessoa.nome)).toEqual(['ana']);
    const sem = Object.fromEntries(e.semCarro.map(s => [s.pessoa.nome, s]));
    expect(Object.keys(sem)).toEqual(['rui', 'ze']);
    expect(sem.rui.desde?.getDate()).toBe(4);
    expect(sem.ze.proxima?.id).toBe('4');
  });

  it('resumo por viatura: com quem está agora e a seguir; ocupadas primeiro', () => {
    expect(e.porViatura.map(x => [x.viatura.chassis, x.atual?.id ?? null, x.proxima?.id ?? null]))
      .toEqual([['A', '1', null], ['B', '2', null], ['C', null, '4'], ['D', null, null]]);
  });

  it('vista por pessoa: as pessoas da agenda e quem tiver reservas', () => {
    const outro = { nome: 'outro', email: 'o@x.pt' };
    expect(pessoasDaAgenda([ana], reservas).map(p => p.nome)).toEqual(['ana', 'rui', 'ze']);
    expect(pessoasDaAgenda([ana, outro], []).map(p => p.nome)).toEqual(['ana', 'outro']);
  });

  it('trocas ao quarto de hora', () => {
    expect(quartoDeHora(d('2027-01-05T10:44:31')).getMinutes()).toBe(30);
  });
});

describe('agenda: sem data de fim e conflitos', () => {
  const r = (id: string, de: string, ate: string | null, nome = id, efetivo?: string | null): Reserva => ({
    id, chassis: 'A', inicio: d(de).toISOString(), fim: ate ? d(ate).toISOString() : null,
    fim_efetivo: efetivo === undefined ? (ate ? d(ate).toISOString() : null) : efetivo && d(efetivo).toISOString(),
    tipo: 'interno', responsavel_nome: nome, responsavel_email: null, cliente_nome: null, notas: null,
    created_by: null, updated_by: null, created_at: '', updated_at: '',
  });
  const p = (de: string, ate: string | null) => ({ chassis: 'A', inicio: d(de), fim: ate ? d(ate) : null });
  const iso = (x: Date | null | undefined) => x && x.toISOString();

  it('sem fim: ativa até à reserva seguinte (fim da vista) ou para sempre', () => {
    expect(ativaEm(r('1', '2027-01-04T09:00', null), d('2030-01-01T10:00'))).toBe(true);
    expect(ativaEm(r('1', '2027-01-04T09:00', null, '1', '2027-01-06T09:00'), d('2027-01-06T10:00'))).toBe(false);
  });

  it('regra do trigger: a sem fim é cortada pela que começa depois dela', () => {
    const aberta = r('1', '2027-01-04T09:00', null);
    expect(bloqueia(aberta, p('2027-01-05T09:00', '2027-01-05T12:00'))).toBe(false);
    expect(bloqueia(aberta, p('2027-01-03T09:00', '2027-01-04T10:00'))).toBe(true);
    expect(bloqueia(aberta, p('2027-01-04T09:00', null))).toBe(true);
    expect(bloqueia(r('2', '2027-01-05T09:00', '2027-01-05T12:00'), p('2027-01-04T09:00', null))).toBe(false);
    expect(bloqueia(r('2', '2027-01-05T09:00', '2027-01-05T12:00'), p('2027-01-05T10:00', null))).toBe(true);
  });

  it('sobreposta no fim: sugere o período até à marcação seguinte', () => {
    const a = analisarConflitos(p('2027-01-05T09:00', '2027-01-05T18:00'), [r('x', '2027-01-05T14:00', '2027-01-05T16:00', 'Rui')]);
    expect(a.bloqueios.map(b => b.id)).toEqual(['x']);
    expect([iso(a.sugestao?.inicio), iso(a.sugestao?.fim)]).toEqual([d('2027-01-05T09:00').toISOString(), d('2027-01-05T14:00').toISOString()]);
  });

  it('começa dentro de outra: sugere começar quando ela acaba (e salta as encostadas)', () => {
    const a = analisarConflitos(p('2027-01-05T10:00', '2027-01-05T18:00'), [
      r('x', '2027-01-05T09:00', '2027-01-05T12:00'),
      r('y', '2027-01-05T12:00', '2027-01-05T13:00'),
    ]);
    expect([iso(a.sugestao?.inicio), iso(a.sugestao?.fim)]).toEqual([d('2027-01-05T13:00').toISOString(), d('2027-01-05T18:00').toISOString()]);
  });

  it('totalmente ocupado: sem sugestão', () => {
    const a = analisarConflitos(p('2027-01-05T10:00', '2027-01-05T11:00'), [r('x', '2027-01-05T09:00', '2027-01-05T12:00')]);
    expect(a.bloqueios).toHaveLength(1);
    expect(a.sugestao).toBeNull();
  });

  it('marcar por cima de um empréstimo sem fim: avisa que tem de devolver', () => {
    const a = analisarConflitos(p('2027-01-08T09:00', '2027-01-08T12:00'), [r('x', '2027-01-04T09:00', null, 'Ana')]);
    expect(a.bloqueios).toEqual([]);
    expect(a.cortadas.map(c => c.id)).toEqual(['x']);
  });

  it('sem fim com marcação mais à frente: avisa até quando fica', () => {
    const a = analisarConflitos(p('2027-01-04T09:00', null), [r('x', '2027-01-08T09:00', '2027-01-08T12:00')]);
    expect(a.bloqueios).toEqual([]);
    expect(a.limite?.id).toBe('x');
  });

  it('alterar a própria reserva não conflitua com ela', () => {
    const a = analisarConflitos(p('2027-01-05T08:00', '2027-01-05T12:00'), [r('x', '2027-01-05T09:00', '2027-01-05T12:00')], 'x');
    expect(a).toEqual({ bloqueios: [], cortadas: [], limite: null, sugestao: null });
  });
});
