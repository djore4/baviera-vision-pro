import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ControlRecord } from '@/types/data';

const hoje = new Date();
const dia = (atras: number) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - atras);
const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  id: `id-${Math.random().toString(36).slice(2)}`, status: 'Carteira', neg: dia(1), mes1: '2027/01', resp: 'JD',
  cliente: 'Cliente', type: 'VN', biz: 'B1', enc: '', chas: 'WBA0001', mat: '', model: 'X1', version: '20e',
  gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, mpa: 0, gkl: 0, csc: 0, ret: 0, fin: 'FS', week198: '', dmat: null, date298: null,
  dfat: null, obs: '', matPedidaEm: null, ...over,
});

let CONTROL: ControlRecord[] = [];
const openEditor = vi.fn();

vi.mock('@/App', () => ({ useAuth: () => ({ session: { user: { email: 'ana@x.pt' } } }) }));
vi.mock('@/contexts/DataContext', () => ({ useData: () => ({ data: { control: CONTROL }, refresh: async () => {} }) }));
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({
    isAdmin: false, canView: () => true, canEdit: () => true, viewingAs: null,
    me: { nome: 'Ana Maria Costa' }, effectiveEmail: 'ana@x.pt',
  }),
}));
vi.mock('@/components/ViewAsBanner', () => ({ ViewAsBanner: () => null }));
vi.mock('@/components/RecordEditor', () => ({ useRecordEditor: () => ({ openEditor }) }));
vi.mock('@/lib/lead-time-entrega', async (orig) => ({
  ...(await orig<typeof import('@/lib/lead-time-entrega')>()),
  carregarEntradasParque: vi.fn(async () => new Map()),
}));
vi.mock('@/lib/leads-cme', async (orig) => ({
  ...(await orig<typeof import('@/lib/leads-cme')>()),
  carregarLeadsCme: vi.fn(async () => null),
}));
vi.mock('@/lib/painel', async (orig) => ({
  ...(await orig<typeof import('@/lib/painel')>()),
  carregarEventosPainel: vi.fn(async () => []),
  carregarBaixas: vi.fn(async () => []),
}));
vi.mock('@/lib/notifications', async (orig) => ({
  ...(await orig<typeof import('@/lib/notifications')>()),
  listNotifications: vi.fn(async () => []),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import DiarioWidgetPage from '@/pages/DiarioWidgetPage';

const montar = () => render(<MemoryRouter><DiarioWidgetPage /></MemoryRouter>);

beforeEach(() => {
  openEditor.mockReset();
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  CONTROL = [
    rec({ resp: 'AC', week198: '12P', model: 'iX1', cliente: 'Maria', chas: 'PARK1' }),       // parque sem matrícula
    rec({ resp: 'AC', fin: 'PP', model: 'X3' }),                                              // financiamento
    rec({ resp: 'ZZ', biz: '', neg: dia(30), model: 'Série 5' }),                             // bizagi (de outro comercial)
    ...Array.from({ length: 8 }, (_, i) => rec({ resp: 'AC', biz: '', neg: dia(20 + i), model: `X7-${i}` })), // 8 sem Bizagi (meus)
  ];
});

describe('Widget do Diário', () => {
  it('cumprimenta o utilizador e mostra por omissão os seus indicadores (Os meus)', async () => {
    montar();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/Ana Costa$/);
    expect(screen.getByTestId('w-escopo')).toHaveValue('meus');
    expect(screen.getByTestId('w-tile-parque')).toHaveAccessibleName(/Viaturas em parque: 1/);
    expect(screen.getByTestId('grafico-sem-bizagi')).toBeInTheDocument();
  });

  it('cada regra aberta mostra todos os itens (sem "ver mais")', async () => {
    montar();
    fireEvent.click(await screen.findByTestId('grafico-sem-bizagi'));
    const regra = screen.getByTestId('w-regra-sem-bizagi');
    for (let i = 0; i < 8; i++) expect(regra).toHaveTextContent(`X7-${i}`);
    expect(regra).not.toHaveTextContent('Série 5');
    expect(within(regra).queryByText(/Ver mais/)).not.toBeInTheDocument();
  });

  it('"Toda a equipa" inclui os de outros comerciais', async () => {
    montar();
    fireEvent.change(await screen.findByTestId('w-escopo'), { target: { value: 'equipa' } });
    fireEvent.click(screen.getByTestId('grafico-sem-bizagi'));
    expect(screen.getByTestId('w-regra-sem-bizagi')).toHaveTextContent('Série 5');
  });

  it('um quadrado do dia abre a lista completa numa folha', async () => {
    montar();
    fireEvent.click(await screen.findByTestId('w-tile-parque'));
    const folha = await screen.findByRole('dialog');
    expect(folha).toHaveTextContent('Viaturas em parque');
    expect(folha).toHaveTextContent('iX1');
    fireEvent.click(within(folha).getByRole('button', { name: /iX1/ }));
    await waitFor(() => expect(openEditor).toHaveBeenCalled());
  });
});
