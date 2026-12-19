import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SubTabsNav } from '@/components/SubTabs';

/* Barra que não cabe (telemóvel): o sub-tab atual fica à vista, medido dentro da barra.
 * O primeiro sub-tab nunca fica cortado (antes, offsetLeft contava a partir da página). */
const itens = ['a', 'b', 'c', 'd'].map(k => ({ key: k, label: k.toUpperCase(), to: `/${k}` }));

function montar(atual: string) {
  // Barra de 200px a começar aos 300px da página; cada sub-tab tem 100px (total 400px).
  const rect = (left: number, width: number) => ({ left, width, right: left + width, top: 0, bottom: 32, height: 32, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(500);   // relativo à página: não deve contar
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'NAV') return rect(300, 200);
    const i = itens.findIndex(t => t.label === this.textContent);
    return rect(300 + i * 100, 100);
  });
  render(<MemoryRouter><SubTabsNav label="Teste" itens={itens} atual={atual} /></MemoryRouter>);
  return screen.getByRole('navigation', { name: 'Teste' });
}

describe('SubTabsNav: deslizar até ao sub-tab atual', () => {
  it('com o primeiro sub-tab escolhido, a barra fica no início (não corta o primeiro)', () => {
    expect(montar('a').scrollLeft).toBe(0);
    vi.restoreAllMocks();
  });

  it('com o terceiro, centra-o dentro da barra', () => {
    // C está a 200px do início da barra; centrar num espaço de 200px com 100px de largura → 150.
    expect(montar('c').scrollLeft).toBe(150);
    vi.restoreAllMocks();
  });
});
