import { describe, it, expect } from 'vitest';
import { abrirDesde, diasAntesDaEntrega, encKey, estadoLead, isBevEmCarteira, mesesAteEntrega, parseMes, resumoLeads, type LeadCme } from '@/lib/leads-cme';
import type { ControlRecord } from '@/types/data';

const hoje = new Date(2026, 11, 3); // 03/12/2026
const lead: LeadCme = { enc: 'E1', aberta_em: '2026-11-20', notas: null };

describe('leads CME', () => {
  it('normaliza a ENC como a base de dados', () => {
    expect(encKey('  ab12 ')).toBe('AB12');
    expect(encKey(null)).toBe('');
  });

  it('lê o mês previsto AAAA/M', () => {
    expect(parseMes('2027/2')).toEqual({ ano: 2027, mes: 2 });
    expect(parseMes('2027/13')).toBeNull();
    expect(parseMes('')).toBeNull();
  });

  it('conta meses até à entrega e a data a partir da qual abrir', () => {
    expect(mesesAteEntrega('2027/2', hoje)).toBe(2);
    expect(mesesAteEntrega('2026/11', hoje)).toBe(-1);
    expect(abrirDesde('2027/2')).toEqual(new Date(2026, 11, 1));
    expect(abrirDesde('2027/1')).toEqual(new Date(2026, 10, 1));
  });

  it('classifica o estado da lead', () => {
    expect(estadoLead({ mes1: '2027/9' }, lead, hoje)).toBe('aberta');
    expect(estadoLead({ mes1: '2026/12' }, undefined, hoje)).toBe('atrasada');
    expect(estadoLead({ mes1: '2026/10' }, undefined, hoje)).toBe('atrasada');
    expect(estadoLead({ mes1: '2027/2' }, undefined, hoje)).toBe('abrir');
    expect(estadoLead({ mes1: '2027/3' }, undefined, hoje)).toBe('aguarda');
    expect(estadoLead({ mes1: '' }, undefined, hoje)).toBe('sem-previsao');
  });

  it('só BEV em carteira entra', () => {
    const base = { bev: 1, status: 'Carteira' } as ControlRecord;
    expect(isBevEmCarteira(base)).toBe(true);
    expect(isBevEmCarteira({ ...base, status: 'Retail' })).toBe(false);
    expect(isBevEmCarteira({ ...base, bev: 0 })).toBe(false);
  });

  it('antecedência face ao fim do mês previsto', () => {
    expect(diasAntesDaEntrega('2026-12-01', '2026/12')).toBe(30);
    expect(diasAntesDaEntrega('2027-01-05', '2026/12')).toBeLessThan(0);
  });

  it('resume por estado', () => {
    expect(resumoLeads(['atrasada', 'abrir', 'abrir', 'aberta', 'aguarda', 'sem-previsao']))
      .toEqual({ total: 6, atrasada: 1, abrir: 2, aguarda: 1, semPrevisao: 1, abertas: 1 });
  });
});
