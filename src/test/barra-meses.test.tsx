import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import { BarraMeses } from '@/components/negocio/BarraMeses';
import { ajustar, anoInteiro, mesesDaFaixa, rotuloFaixa, trimestreAtual, type Faixa, type Limite } from '@/lib/periodo-meses';

const HOJE = new Date('2026-05-15T12:00:00');

describe('periodo-meses', () => {
  it('nunca deixa escolher meses futuros', () => {
    expect(ajustar({ ano: 2026, de: 4, ate: 9 }, HOJE)).toEqual({ ano: 2026, de: 4, ate: 5 });
    expect(ajustar({ ano: 2026, de: 8, ate: 9 }, HOJE)).toEqual({ ano: 2026, de: 5, ate: 5 });
    // Uma faixa toda no futuro (ex.: escolhida nas Entregas) passa ao mês atual.
    expect(ajustar({ ano: 2027, de: 1, ate: 2 }, HOJE)).toEqual({ ano: 2026, de: 5, ate: 5 });
    expect(anoInteiro(2025, HOJE)).toEqual({ ano: 2025, de: 1, ate: 12 });
    expect(trimestreAtual(HOJE)).toEqual({ ano: 2026, de: 4, ate: 5 });
  });

  it('com limite (Entregas) chega aos meses seguintes, também no ano seguinte', () => {
    const lim: Limite = { ano: 2027, mes: 3 };
    expect(ajustar({ ano: 2026, de: 4, ate: 9 }, HOJE, lim)).toEqual({ ano: 2026, de: 4, ate: 9 });
    expect(ajustar({ ano: 2027, de: 2, ate: 6 }, HOJE, lim)).toEqual({ ano: 2027, de: 2, ate: 3 });
    expect(ajustar({ ano: 2027, de: 5, ate: 6 }, HOJE, lim)).toEqual({ ano: 2027, de: 3, ate: 3 });
    expect(trimestreAtual(HOJE, lim)).toEqual({ ano: 2026, de: 4, ate: 6 });
    expect(anoInteiro(2026, HOJE, lim)).toEqual({ ano: 2026, de: 1, ate: 12 });
  });

  it('meses e rótulo', () => {
    expect(mesesDaFaixa({ ano: 2026, de: 3, ate: 5 })).toEqual(['2026/03', '2026/04', '2026/05']);
    expect(rotuloFaixa({ ano: 2026, de: 3, ate: 5 })).toBe('Mar – Mai 2026');
    expect(rotuloFaixa({ ano: 2026, de: 5, ate: 5 })).toBe('Mai 2026');
  });
});

describe('BarraMeses: arrastar', () => {
  // jsdom não tem PointerEvent nem geometria: 12 meses em 1200 px (100 px cada).
  beforeAll(() => {
    if (!('PointerEvent' in window)) (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = MouseEvent;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 1200, top: 0, height: 36, right: 1200, bottom: 36, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
  });

  const Teste = ({ inicial }: { inicial: Faixa }) => {
    const [f, setF] = useState(inicial);
    return <BarraMeses valor={f} onChange={setF} hoje={HOJE} anoMin={2024} />;
  };
  const grupo = () => screen.getByRole('group', { name: /Meses de/ });
  const arrastar = (de: number, ate: number) => {
    fireEvent.pointerDown(grupo(), { clientX: de, button: 0, pointerId: 1 });
    fireEvent.pointerMove(grupo(), { clientX: ate, pointerId: 1 });
    fireEvent.pointerUp(grupo(), { clientX: ate, pointerId: 1 });
  };

  it('arrastar de Fev a Abr escolhe a faixa; para lá do mês atual fica no mês atual', () => {
    render(<Teste inicial={{ ano: 2026, de: 5, ate: 5 }} />);
    arrastar(150, 350);
    expect(screen.getByText('Fev – Abr 2026')).toBeTruthy();
    arrastar(250, 1100); // do meio (Mar) para Nov: corta no mês atual
    expect(screen.getByText('Mar – Mai 2026')).toBeTruthy();
  });

  it('agarrar a ponta estica a faixa; clicar na ponta sem arrastar escolhe só esse mês', () => {
    render(<Teste inicial={{ ano: 2026, de: 2, ate: 4 }} />);
    arrastar(150, 50); // agarra Fev e leva-o a Jan
    expect(screen.getByText('Jan – Abr 2026')).toBeTruthy();
    arrastar(350, 350); // clique em Abr
    expect(screen.getByText('Abr 2026')).toBeTruthy();
  });

  it('Shift+clique estende a partir do início', () => {
    render(<Teste inicial={{ ano: 2025, de: 3, ate: 3 }} />);
    fireEvent.pointerDown(grupo(), { clientX: 950, button: 0, pointerId: 1, shiftKey: true });
    fireEvent.pointerUp(grupo(), { clientX: 950, pointerId: 1 });
    expect(screen.getByText('Mar – Out 2025')).toBeTruthy();
  });
});

describe('BarraMeses: meses seguintes (Entregas)', () => {
  const Teste = ({ inicial, limite }: { inicial: Faixa; limite?: Limite }) => {
    const [f, setF] = useState(inicial);
    return <BarraMeses valor={f} onChange={setF} hoje={HOJE} anoMin={2024} limite={limite} />;
  };

  it('sem limite os meses futuros estão bloqueados e não há ano seguinte', () => {
    render(<Teste inicial={{ ano: 2026, de: 5, ate: 5 }} />);
    expect((screen.getByRole('button', { name: 'Jun (futuro)' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Ano seguinte' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('com limite escolhem-se os meses até ao limite e passa-se ao ano seguinte', () => {
    render(<Teste inicial={{ ano: 2026, de: 5, ate: 5 }} limite={{ ano: 2027, mes: 2 }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set (previsão)' }), { detail: 0 });
    expect(screen.getByText('Set 2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ano seguinte' }));
    expect(screen.getByText('Fev 2027')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Mar (futuro)' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Ano seguinte' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
