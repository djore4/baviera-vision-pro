import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const { db, rpc, toast } = vi.hoisted(() => ({ db: {} as Record<string, unknown[]>, rpc: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/integrations/supabase/client', () => {
  // Construtor de queries: qualquer encadeamento devolve as linhas da tabela.
  const q = (t: string) => {
    const p: Record<string, unknown> = { then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: db[t] ?? [], error: null }).then(ok) };
    for (const m of ['select', 'order', 'lt', 'or', 'eq', 'insert', 'delete', 'upsert', 'update']) p[m] = () => p;
    return p;
  };
  return { supabase: { from: q, rpc: (...a: unknown[]) => rpc(...a) } };
});
import AtribuicaoPanel from '@/components/demos/AtribuicaoPanel';

const via = (chassis: string, modelo: string, pvb: number, tipologia = ['ICE']) => ({
  chassis, modelo, versao: '', matricula: 'AA00BB', tipologia, local: ['Aveiro'], marca: 'BMW', estado_negocio: 'VD', reserva_expira: null, inputs: { pvb },
});

beforeEach(() => {
  Object.assign(db, {
    atribuicao_pessoas: [{ id: 'p1', nome: 'Ana', email: null, ativo: true }, { id: 'p2', nome: 'Rui', email: null, ativo: true }, { id: 'p3', nome: 'Zé', email: null, ativo: false }],
    atribuicao_regras: [{ id: 'r', tipo: 'modelo', valor: 'Série 7' }], atribuicao_viaturas: [], atribuicao_rondas: [], agenda_demos_v: [],
  });
  toast.success.mockReset(); toast.error.mockReset(); rpc.mockReset();
  rpc.mockImplementation(async (fn: string) => fn === 'demos_viaturas'
    ? { data: [via('A', 'X1', 40000), via('B', 'X3', 60000), via('S', 'Série 7', 100000)], error: null }
    : { data: 'nova', error: null });
});
const sel = (n: string) => screen.getByLabelText(`Viatura de ${n}`) as HTMLSelectElement;

describe('painel de atribuição', () => {
  it('propõe só com o lote e as pessoas ativas, troca à mão e guarda', async () => {
    render(<AtribuicaoPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Propor distribuição' }));
    expect([sel('Ana').value, sel('Rui').value].sort()).toEqual(['A', 'B']);
    expect(screen.queryByLabelText('Viatura de Zé')).toBeNull();

    const [ana, rui] = [sel('Ana').value, sel('Rui').value];
    fireEvent.change(sel('Ana'), { target: { value: rui } });
    expect([sel('Ana').value, sel('Rui').value]).toEqual([rui, ana]);

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Quinzena guardada.'));
    const args = rpc.mock.calls.find(c => c[0] === 'atribuicao_guardar')![1];
    expect(args.p_id).toBeNull();
    expect(args.p_linhas).toHaveLength(2);
    expect(args.p_linhas.every((l: { manual: boolean; valor: number }) => l.manual && l.valor > 0)).toBe(true);
  });

  it('voltar a propor muda a distribuição a cada clique; com tudo trancado, explica porquê', async () => {
    render(<AtribuicaoPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Propor distribuição' }));
    for (let i = 0; i < 4; i++) {
      const antes = sel('Ana').value;
      fireEvent.click(screen.getByRole('button', { name: 'Voltar a propor' }));
      expect(sel('Ana').value).not.toBe(antes);
    }
    for (const n of ['Ana', 'Rui']) fireEvent.click(screen.getByRole('button', { name: `Trancar ${n}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar a propor' }));
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('trancadas'));
  });

  it('avisa quando as viaturas não chegam para todos', async () => {
    db.atribuicao_regras = [{ id: 'r', tipo: 'modelo', valor: 'Série 7' }, { id: 'r2', tipo: 'modelo', valor: 'X3' }];
    render(<AtribuicaoPanel />);
    expect(await screen.findByText('Falta 1 viatura para todos levarem carro')).toBeTruthy();
  });
});
