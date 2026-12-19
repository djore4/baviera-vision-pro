import { describe, it, expect } from 'vitest';
import { atalhos, paraInputLocal, validarLembrete } from '@/lib/lembretes';

describe('lembretes', () => {
  const agora = new Date(2026, 11, 19, 15, 30);   // sábado
  it('valida texto e hora no futuro', () => {
    expect(validarLembrete('  ', new Date(2026, 11, 20))).toMatch(/Escreve/);
    expect(validarLembrete('x', null, agora)).toMatch(/data/);
    expect(validarLembrete('x', new Date(2026, 11, 19, 15, 0), agora)).toMatch(/futuro/);
    expect(validarLembrete('x'.repeat(301), new Date(2026, 11, 20), agora)).toMatch(/300/);
    expect(validarLembrete('Ligar', new Date(2026, 11, 20, 9), agora)).toBeNull();
  });
  it('atalhos: daqui a 1 h, amanhã 9h e segunda 9h', () => {
    const [h, am, seg] = atalhos(agora);
    expect(paraInputLocal(h.quando)).toBe('2026-12-19T16:30');
    expect(paraInputLocal(am.quando)).toBe('2026-12-20T09:00');
    expect(paraInputLocal(seg.quando)).toBe('2026-12-21T09:00');
  });
  it('à segunda, "Segunda 9h" é a da semana seguinte', () => {
    expect(paraInputLocal(atalhos(new Date(2026, 11, 21, 8))[2].quando)).toBe('2026-12-28T09:00');
  });
});
