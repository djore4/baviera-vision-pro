import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ControlRecord } from '@/types/data';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: '', neg: null, mes1: '', resp: 'AB', cliente: '', type: 'VN', biz: '', enc: '',
  chas: '', mat: '', model: 'X1', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0,
  csc: 0, ret: 0, fin: '', week198: '', dmat: null, date298: null,
  dfat: null, obs: '', ...over,
});
const d = (iso: string) => new Date(`${iso}T12:00:00`);

const CONTROL: ControlRecord[] = [
  rec({ id: 'p1', status: 'Retail', neg: d('2026-11-05'), mes1: '2026/11', resp: 'AB', fin: 'PP' }),
  rec({ id: 'p2', status: 'Carteira', neg: d('2026-12-03'), mes1: '2027/02', resp: 'CD', bev: 1, enc: 'E1', gkl: 1 }),
  rec({ id: 'p3', status: 'Matricula', neg: d('2026-12-10'), mes1: '2027/01', resp: 'AB', bev: 1, enc: 'E2', mPerf: 1 }),
  rec({ id: 'p4', status: 'Carteira', neg: d('2025-06-10'), mes1: '2027/03', resp: 'CD', bev: 1, enc: 'E3', qor: 1 }),
];
const openNew = vi.fn();

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({
    data: { control: CONTROL, objetivosTotal: [], objetivosResp: [] },
    filter: { years: [], quarters: [], months: [] }, setFilter: vi.fn(), availablePeriods: { years: [] },
  }),
}));
vi.mock('@/components/RecordEditor', () => ({ useRecordEditor: () => ({ openEditor: vi.fn(), openNew, deleteRecord: vi.fn() }) }));
vi.mock('@/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canEdit: () => true, canView: () => true }) }));
vi.mock('@/hooks/useLeadsCme', () => ({ useLeadsCme: () => new Map([['E1', { enc: 'E1', aberta_em: '2026-12-01', notas: null }]]) }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('@/components/ImportarButton', () => ({ default: () => null }));
vi.mock('recharts', async () => {
  const React = await import('react');
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Stub, BarChart: Stub, Bar: Stub, XAxis: Stub, YAxis: Stub, CartesianGrid: Stub,
    Tooltip: Stub, Legend: Stub, LabelList: Stub, PieChart: Stub, Pie: Stub, Cell: Stub, AreaChart: Stub, Area: Stub,
  };
});

import ProducaoPage from '@/pages/ProducaoPage';
import CarteiraPage from '@/pages/CarteiraPage';
import { reporPeriodoNegocio } from '@/lib/periodo-meses';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d('2026-12-15')); reporPeriodoNegocio(); });
afterEach(() => vi.useRealTimers());

describe('Negócio VN · Produção', () => {
  const abrir = () => render(<MemoryRouter><ProducaoPage emNegocio /></MemoryRouter>);

  it('filtra pela barra de meses (dezembro por omissão) e estica para trás', () => {
    abrir();
    expect(screen.getByText('Detalhe (2)')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Dez' }), { key: 'ArrowLeft', shiftKey: true });
    expect(screen.getByText('Detalhe (3)')).toBeTruthy();
    // Ano anterior: só p4 (junho de 2025) no ano inteiro.
    fireEvent.click(screen.getByRole('button', { name: 'Ano anterior' }));
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    expect(screen.getByText('Detalhe (1)')).toBeTruthy();
  });

  it('sem método de pagamento; "Novo negócio" no topo, uma só vez', () => {
    abrir();
    expect(screen.queryByText('Método de Pagamento')).toBeNull();
    const botoes = screen.getAllByRole('button', { name: /Novo negócio/ });
    expect(botoes).toHaveLength(1);
    expect(within(screen.getByRole('region', { name: 'Período' })).getByRole('button', { name: /Novo negócio/ })).toBeTruthy();
    fireEvent.click(botoes[0]);
    expect(openNew).toHaveBeenCalled();
  });

  it('sem botão "Filtros"; rankings do trimestre e do ano até hoje, independentes da barra', () => {
    abrir();
    expect(screen.queryByRole('button', { name: /^Filtros/ })).toBeNull();
    const tri = screen.getByText('Acumulado do trimestre (T4 2026)').closest('div')!.parentElement!;
    const ano = screen.getByText('Acumulado do ano (2026)').closest('div')!.parentElement!;
    // T4 2026: p1 (nov) e p3 para AB, p2 para CD; p4 é de 2025. A barra (só dezembro) não conta.
    expect(within(tri).getByText('3 negócios')).toBeTruthy();
    const linhas = within(tri).getAllByRole('button');
    expect(linhas[0].textContent).toBe('1AB2');
    expect(linhas[1].textContent).toBe('2CD1');
    expect(within(ano).getByText('3 negócios')).toBeTruthy();
    // Clicar num vendedor filtra a página.
    fireEvent.click(linhas[1]);
    expect(screen.getByText('Detalhe (1)')).toBeTruthy();
  });

  it('o tab Produção antigo fica como estava', () => {
    render(<MemoryRouter><ProducaoPage /></MemoryRouter>);
    expect(screen.getByText('Método de Pagamento')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Período' })).toBeNull();
  });
});

describe('Negócio VN · Carteira', () => {
  it('troca o método de pagamento pelo Resumo Leads CME, que filtra a tabela', () => {
    render(<MemoryRouter><CarteiraPage emNegocio /></MemoryRouter>);
    expect(screen.queryByText('Método de Pagamento')).toBeNull();
    expect(screen.getByText('Resumo Leads CME')).toBeTruthy();
    // 3 BEV em carteira, 1 com lead (E1).
    expect(screen.getByText('33%')).toBeTruthy();
    expect(screen.getByText('1/3')).toBeTruthy();
    expect(screen.getByText('Carteira (3)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Aberta/ }));
    expect(screen.getByText('Carteira (1)')).toBeTruthy();
  });

  it('sem botão "Filtros"; gráfico da carteira no dia 1 de cada mês', () => {
    render(<MemoryRouter><CarteiraPage emNegocio /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /^Filtros/ })).toBeNull();
    expect(screen.getByText('Evolução da Carteira (últimos 12 meses)')).toBeTruthy();
    // 1 dez: p2 (neg 3 dez) e p3 (10 dez) ainda não entraram; p4 (jun 2025) está → 1.
    expect(screen.getByText('a 1 Dez 26')).toBeTruthy();
    // Previsão: p2, p3 e p4 só saem em 2027 → 3.
    expect(screen.getByText('Previsão a 1 Jan 27: 3')).toBeTruthy();
  });

  it('sem "Novo negócio" no sub tab; o tab Carteira antigo mantém-no', () => {
    const { unmount } = render(<MemoryRouter><CarteiraPage emNegocio /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /Novo negócio/ })).toBeNull();
    expect(screen.getByPlaceholderText('Pesquisar...')).toBeTruthy();
    unmount();
    render(<MemoryRouter><CarteiraPage /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Novo negócio/ })).toBeTruthy();
  });

  it('o tab Carteira antigo continua com o botão "Filtros" e sem a evolução', () => {
    render(<MemoryRouter><CarteiraPage /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Filtros/ })).toBeTruthy();
    expect(screen.queryByText('Evolução da Carteira (últimos 12 meses)')).toBeNull();
  });

  it('Tipologia conta QoR, BEV, GKL e M', () => {
    render(<MemoryRouter><CarteiraPage emNegocio /></MemoryRouter>);
    ['1 QoR', '3 BEV', '1 GKL', '1 M'].forEach(t => expect(screen.getByText(t)).toBeTruthy());
  });
});
