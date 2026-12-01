import { describe, expect, it } from 'vitest';
import { seasonalFlags } from '@/lib/seasonal';

describe('seasonalFlags.xmas', () => {
  it.each([
    [new Date(2026, 10, 30), false],
    [new Date(2026, 11, 1), true],
    [new Date(2026, 11, 25), true],
    [new Date(2027, 0, 6), true],
    [new Date(2027, 0, 7), false],
    [new Date(2026, 5, 15), false],
  ])('%s → %s', (d, esperado) => {
    expect(seasonalFlags(d).xmas).toBe(esperado);
  });
  it('?season=xmas força a época', () => {
    expect(seasonalFlags(new Date(2026, 5, 15), 'xmas').xmas).toBe(true);
  });
});
