import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

/* Passar um negócio do Funil a Carteira: o vendedor pede, o administrador decide; em Carteira a
 * ficha é só de consulta para o vendedor. */

type Linha = Record<string, unknown>;
const rpc = vi.fn();
let PEDIDOS: Linha[] = [];
let LINHA: Linha = {};
let ALTERADAS: Linha[] = [];
const update = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: (t: string) => t === 'painel_pedidos'
      ? { select: () => ({ eq: () => ({ order: async () => ({ data: PEDIDOS, error: null }) }) }) }
      : {
          select: () => ({ eq: () => ({ single: async () => ({ data: LINHA }), maybeSingle: async () => ({ data: null }) }) }),
          update: (p: unknown) => { update(p); return { eq: () => ({ select: async () => ({ data: ALTERADAS, error: null }) }) }; },
        },
  },
}));
let perms: Record<string, boolean> = {};
let admin = false;
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({ canEdit: (t: string) => !!perms[t], canView: () => true, isAdmin: admin }),
}));
const refresh = vi.fn(async () => {});
const DATA = { control: [
  { id: 'a', status: 'Quente', resp: 'JL', type: 'VN', model: 'iX1', version: 'eDrive20', cliente: 'Completo', obs: '', neg: null, mes1: '2099/03' },
  { id: 'b', status: 'Morno', resp: 'JL', type: 'VN', model: '', version: 'V2', cliente: 'Sem modelo', obs: '', neg: null, mes1: '' },
  { id: 'c', status: 'Frio', resp: 'AB', type: 'VN', model: 'X1', version: 'V3', cliente: 'Alheio', obs: '', neg: null, mes1: '' },
] };
vi.mock('@/contexts/DataContext', () => ({ useData: () => ({ data: DATA, refresh }) }));
const erro = vi.fn();
vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: (...a: unknown[]) => erro(...a) } }));

import FunilPage from '@/pages/FunilPage';
import { RecordEditorProvider, hojeIso } from '@/components/RecordEditor';

const montar = () => render(<RecordEditorProvider><FunilPage /></RecordEditorProvider>);
const linha = (cliente: string) => within(screen.getByText(cliente).closest('tr')!);
const pedido = (chave: string) => ({
  id: 7, tipo: 'carteira', regra: 'funil', chave, dados: { neg: '2026-12-20', mes: '2099/03', nota: null }, descricao: 'Completo · iX1 (JL)',
  estado: 'pendente', created_by: 'jl@x.pt', created_by_nome: 'Joana', created_at: '2026-12-20T10:00:00Z',
});

beforeEach(() => {
  perms = {}; admin = false; PEDIDOS = []; LINHA = {}; ALTERADAS = [];
  rpc.mockReset(); update.mockReset(); erro.mockReset(); refresh.mockClear();
  rpc.mockImplementation(async (fn: string) => fn === 'minhas_iniciais' ? { data: ['JL'], error: null } : { data: 1, error: null });
});

describe('Funil — passar a negócio', () => {
  it('o vendedor pede só pelos seus, com data de negócio e mês de entrega', async () => {
    perms = { funil: true };
    montar();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Passar a negócio' })).toHaveLength(2));
    expect(linha('Alheio').queryByRole('button')).toBeNull();
    fireEvent.click(linha('Completo').getByRole('button', { name: 'Passar a negócio' }));
    const dlg = within(await screen.findByRole('dialog'));
    expect(dlg.getByLabelText('Data de negócio')).toHaveValue(hojeIso());
    fireEvent.click(dlg.getByRole('button', { name: 'Enviar pedido' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('funil_pedir_carteira', { p_id: 'a', p_neg: hojeIso(), p_mes: '2099/03', p_nota: null }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sem mês de entrega não envia; sem modelo manda preencher a ficha', async () => {
    perms = { funil: true };
    montar();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Passar a negócio' })).toHaveLength(2));
    fireEvent.click(linha('Completo').getByRole('button', { name: 'Passar a negócio' }));
    const dlg = within(await screen.findByRole('dialog'));
    fireEvent.change(within(dlg.getByRole('group')).getAllByRole('combobox')[0], { target: { value: '' } });
    expect(dlg.getByRole('button', { name: 'Enviar pedido' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(linha('Sem modelo').getByRole('button', { name: 'Passar a negócio' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('preenche na ficha: modelo');
    expect(screen.queryByRole('button', { name: 'Enviar pedido' })).toBeNull();
  });

  it('com pedido à espera: mostra "Por aprovar" e não deixa repetir, mas continua a poder eliminar', async () => {
    perms = { funil: true };
    PEDIDOS = [pedido('a')];
    montar();
    await waitFor(() => expect(linha('Completo').getByText('Por aprovar')).toBeInTheDocument());
    expect(linha('Completo').queryByRole('button', { name: 'Passar a negócio' })).toBeNull();
    expect(linha('Completo').getByRole('button', { name: 'Eliminar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aprovar/ })).toBeNull();
  });

  it('o administrador aprova no próprio Funil e os negócios recarregam', async () => {
    perms = { dados: true, funil: true }; admin = true;
    PEDIDOS = [pedido('a'), { ...pedido('z'), id: 8, tipo: 'baixa', regra: 'sem-bizagi' }];
    montar();
    const card = await screen.findByTestId('painel-pedidos');
    expect(card).toHaveTextContent('Passar a negócio (Carteira)');
    expect(within(card).getAllByRole('button', { name: /Aprovar/ })).toHaveLength(1); // os do Diário ficam no Diário
    expect(screen.queryByRole('button', { name: 'Passar a negócio' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: /Aprovar/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('painel_decidir', { p_id: 7, p_aprovar: true, p_nota: null }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});

describe('Ficha do negócio — vendedor', () => {
  const abrir = async () => {
    perms = { funil: true };
    montar();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Eliminar' })).toHaveLength(2));
    fireEvent.click(screen.getByText('Completo'));
  };

  it('já em Carteira: só consulta, sem Guardar nem Eliminar', async () => {
    LINHA = { id: 'a', status: 'Carteira', resp: 'JL', id_cliente: 'Completo' };
    await abrir();
    expect(await screen.findByText('Registo (só consulta)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
    expect(screen.getByDisplayValue('Carteira')).toBeDisabled();
  });

  it('no funil edita; se o negócio entretanto passou a Carteira, avisa em vez de fingir que gravou', async () => {
    LINHA = { id: 'a', status: 'Quente', resp: 'JL', id_cliente: 'Completo' };
    await abrir();
    await waitFor(() => expect(screen.getByDisplayValue('Quente')).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(erro).toHaveBeenCalledWith(expect.stringContaining('já não está no funil')));
    expect(screen.getByText('Editar Registo')).toBeInTheDocument();
  });
});
