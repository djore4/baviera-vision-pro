import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TooltipPizza } from '@/components/charts/TooltipPizza';

describe('TooltipPizza', () => {
  it('mostra a cor da fatia (não preto), o valor e a %', () => {
    const { container } = render(
      <TooltipPizza active total={8} payload={[{ name: 'Aberta', value: 6, payload: { cor: '#16A34A' } }]} />,
    );
    expect(screen.getByText('Aberta')).toBeTruthy();
    expect(screen.getByText('6 (75%)')).toBeTruthy();
    const quadrado = container.querySelector('span[style]') as HTMLElement;
    expect(quadrado.style.backgroundColor).toBe('rgb(22, 163, 74)');
  });

  it('não mostra nada sem estar ativo', () => {
    const { container } = render(<TooltipPizza payload={[{ name: 'x', value: 1 }]} />);
    expect(container.innerHTML).toBe('');
  });
});
