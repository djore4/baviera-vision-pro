import { describe, it, expect } from 'vitest';
import { isVendedorVN, aplicaCartaoGo, doLocalCcgo, intervaloDoMes } from '@/lib/cartao-go';

/* Cartão Caetano Go: a quem se aplica e o mês de contagem (o pop-up de lembrete foi retirado). */

describe('Cartão Caetano Go — regras', () => {
  it('só a função "Vendedor VN" (sem distinguir maiúsculas/espaços)', () => {
    expect(isVendedorVN('Vendedor VN')).toBe(true);
    expect(isVendedorVN('  vendedor vn ')).toBe(true);
    expect(isVendedorVN('Vendedor VU')).toBe(false);
    expect(isVendedorVN('Vendedor')).toBe(false);
    expect(isVendedorVN(null)).toBe(false);
  });

  it('só Vendedor VN de Aveiro (local canónico, também em texto/alias)', () => {
    expect(aplicaCartaoGo({ perfil: 'Vendedor VN', local: ['Aveiro'] })).toBe(true);
    expect(aplicaCartaoGo({ perfil: 'Vendedor VN', local: ['Porto', 'Aveiro'] })).toBe(true);
    expect(aplicaCartaoGo({ perfil: 'Vendedor VN', local: 'Caetano Aveiro 2' })).toBe(true);
    expect(aplicaCartaoGo({ perfil: 'Vendedor VN', local: ['Porto'] })).toBe(false);
    expect(aplicaCartaoGo({ perfil: 'Vendedor VN', local: null })).toBe(false);
    expect(aplicaCartaoGo({ perfil: 'Vendedor VU', local: ['Aveiro'] })).toBe(false);
    expect(aplicaCartaoGo(null)).toBe(false);
  });

  it('o tab só mostra quem é de Aveiro (qualquer função)', () => {
    expect(doLocalCcgo({ local: ['Aveiro'] })).toBe(true);
    expect(doLocalCcgo({ local: ['Porto', 'Aveiro'] })).toBe(true);
    expect(doLocalCcgo({ local: 'Caetano Aveiro 2' })).toBe(true);
    expect(doLocalCcgo({ local: ['Porto'] })).toBe(false);
    expect(doLocalCcgo({ local: null })).toBe(false);
    expect(doLocalCcgo(null)).toBe(false);
  });

  it('função única "Vendedor": só a equipa BMW VN (e no local certo)', () => {
    expect(aplicaCartaoGo({ perfil: 'Vendedor', equipa: 'BMW VN', local: ['Aveiro'] })).toBe(true);
    expect(aplicaCartaoGo({ perfil: 'Vendedor', equipa: 'BMW VU', local: ['Aveiro'] })).toBe(false);
    expect(aplicaCartaoGo({ perfil: 'Vendedor', equipa: null, local: ['Aveiro'] })).toBe(false);
    expect(aplicaCartaoGo({ perfil: 'Vendedor', equipa: 'BMW VN', local: ['Porto'] })).toBe(false);
  });

  it('o mês conta de 1 a 1 (fronteiras certas, incluindo dezembro)', () => {
    expect(intervaloDoMes(new Date(2026, 10, 15))).toEqual({ de: '2026-11-01', ate: '2026-12-01' });
    expect(intervaloDoMes(new Date(2026, 11, 31))).toEqual({ de: '2026-12-01', ate: '2027-01-01' });
  });
});
