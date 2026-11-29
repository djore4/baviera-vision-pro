import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

let controlRows: unknown[] = [];
let controlErro: string | null = null;
const pedidos: [number, number][] = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: () => ({
          range: (a: number, b: number) => {
            pedidos.push([a, b]);
            return Promise.resolve(controlErro ? { data: null, error: { message: controlErro } } : { data: controlRows.slice(a, b + 1), error: null });
          },
        }),
      }),
    }),
  },
}));
vi.mock('@/lib/objetivos', () => ({ loadObjetivos: async () => ({ objetivosTotal: [], objetivosResp: [] }) }));

import { DataProvider, useData } from '@/contexts/DataContext';

const Sonda = () => {
  const { data, error } = useData();
  return <div><span data-testid="n">{data ? data.control.length : 'sem dados'}</span><span data-testid="erro">{error ?? ''}</span></div>;
};
const linha = (i: number) => ({ id: `r${i}`, status: 'Carteira', resp: 'AB', neg: null });

describe('DataProvider', () => {
  beforeEach(() => { controlRows = []; controlErro = null; pedidos.length = 0; });

  it('lê mais de 1000 registos (paginado) em vez de cortar no limite do servidor', async () => {
    controlRows = Array.from({ length: 2300 }, (_, i) => linha(i));
    render(<DataProvider><Sonda /></DataProvider>);
    await waitFor(() => expect(screen.getByTestId('n').textContent).toBe('2300'));
    expect(pedidos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(screen.getByTestId('erro').textContent).toBe('');
  });

  it('um erro de leitura aparece como mensagem, não como ecrã vazio sem explicação', async () => {
    controlErro = 'timeout';
    render(<DataProvider><Sonda /></DataProvider>);
    await waitFor(() => expect(screen.getByTestId('erro').textContent).toMatch(/Não foi possível carregar os dados \(timeout\)/));
    expect(screen.getByTestId('n').textContent).toBe('sem dados');
  });
});
