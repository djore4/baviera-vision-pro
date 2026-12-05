import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import {
  HORA_INI, SLOTS_DIA, duracao, horaNoDia, isFimDeSemana, responsaveisDoLocal, segmentos, segundaDaSemana, slotParaData, somaDias,
} from '@/lib/agenda';

const d = (s: string) => new Date(s); // hora local
const dias = (de: string, n: number) => Array.from({ length: n }, (_, i) => somaDias(d(de), i));

describe('agenda: geometria', () => {
  it('slots de 1h das 8h às 20h', () => {
    expect(HORA_INI).toBe(8);
    expect(SLOTS_DIA).toBe(12);
    expect(slotParaData(d('2027-01-04T15:30'), 2).getHours()).toBe(10);
  });

  it('semana começa à segunda; sábado e domingo são fim de semana', () => {
    expect(segundaDaSemana(d('2027-01-10T12:00')).getDate()).toBe(4); // domingo → segunda 4
    expect(isFimDeSemana(d('2027-01-09T12:00'))).toBe(true);
    expect(isFimDeSemana(d('2027-01-08T12:00'))).toBe(false);
  });

  it('reserva dentro do dia: um segmento com início e fim', () => {
    expect(segmentos(d('2027-01-04T09:30'), d('2027-01-04T11:00'), dias('2027-01-04', 3)))
      .toEqual([{ dia: 0, de: 1.5, ate: 3, primeiro: true, ultimo: true }]);
  });

  it('empréstimo de vários dias: corta ao horário visível de cada dia', () => {
    const s = segmentos(d('2027-01-04T17:00'), d('2027-01-06T10:00'), dias('2027-01-04', 7));
    expect(s).toEqual([
      { dia: 0, de: 9, ate: 12, primeiro: true, ultimo: false },
      { dia: 1, de: 0, ate: 12, primeiro: false, ultimo: false },
      { dia: 2, de: 0, ate: 2, primeiro: false, ultimo: true },
    ]);
  });

  it('fora do horário ou da janela não desenha', () => {
    expect(segmentos(d('2027-01-04T20:00'), d('2027-01-05T08:00'), dias('2027-01-04', 2))).toEqual([]);
    expect(segmentos(d('2027-02-01T09:00'), d('2027-02-01T10:00'), dias('2027-01-04', 7))).toEqual([]);
  });

  it('hora no dia e duração', () => {
    expect(horaNoDia(d('2027-01-04T07:59'))).toBeNull();
    expect(horaNoDia(d('2027-01-04T12:30'))).toBe(4.5);
    expect(horaNoDia(d('2027-01-04T20:00'))).toBeNull();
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
