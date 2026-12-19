import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import type { ControlRecord } from '@/types/data';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: '', neg: null, mes1: '', resp: 'AB', cliente: '', type: 'VN', biz: '', enc: '',
  chas: '', mat: '', model: 'X1', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0,
  csc: 0, ret: 0, fin: '', week198: '', dmat: null, date298: null,
  dfat: null, obs: '', ...over,
});
const d = (iso: string) => new Date(`${iso}T12:00:00`);

const CONTROL: ControlRecord[] = [
  rec({ id: 'h1', status: 'Retail', mes1: '2026/11' }),                         // herdado entregue em nov
  rec({ id: 'h2', status: 'Carteira', mes1: '2027/02' }),                       // herdado em carteira
  rec({ id: 'n1', status: 'Retail', neg: d('2026-11-03'), mes1: '2026/12', qor: 1, bev: 1, fin: 'PP' }), // entra nov, sai dez
  rec({ id: 'n2', status: 'Matricula', neg: d('2026-11-10'), mes1: '2026/12' }),// entra nov, por entregar em dez
  rec({ id: 'n3', status: 'Carteira', neg: d('2026-12-02'), mes1: '2027/03' }), // entra dez
];
const openEditor = vi.fn();

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({ data: { control: CONTROL, objetivosTotal: [{ mes: '2026/12', orcado: 4, range2: 2, range3: 3, real: 0, qor: 2, bev: 4 }], objetivosResp: [] } }),
}));
vi.mock('@/components/RecordEditor', () => ({ useRecordEditor: () => ({ openEditor }) }));
vi.mock('recharts', async () => {
  const React = await import('react');
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { ResponsiveContainer: Stub, PieChart: Stub, Pie: Stub, Cell: Stub, Tooltip: Stub };
});
vi.mock('@/hooks/useLeadsCme', () => ({ useLeadsCme: () => null }));

import { MemoryRouter } from 'react-router-dom';
import NegocioPageBase from '@/pages/NegocioPage';
import { reporPeriodoNegocio } from '@/lib/periodo-meses';

const NegocioPage = () => <MemoryRouter><NegocioPageBase /></MemoryRouter>;

/** Os gráficos do modo Entregas estão colapsados em "Indicadores". */
const abrirIndicadores = () => fireEvent.click(screen.getByRole('button', { name: 'Indicadores' }));
const caixa = (k: string) => screen.getByText(k).parentElement as HTMLElement;

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d('2026-12-15')); reporPeriodoNegocio(); });
afterEach(() => vi.useRealTimers());

describe('Negócio VN', () => {
  it('abre em dezembro com a ponte a fechar', () => {
    render(<NegocioPage />);
    // Início dez: h2 + n2 + n1 (h1 saiu em nov) = 3; entra n3; sai n1 → fim 3.
    expect(within(caixa('Carteira no início')).getByText('3')).toBeTruthy();
    expect(within(caixa('Entradas')).getByText('1')).toBeTruthy();
    expect(within(caixa('Entregas')).getByText('1')).toBeTruthy();
    expect(within(caixa('Carteira no fim')).getByText('3')).toBeTruthy();
  });

  it('já não mostra a evolução da carteira', () => {
    render(<NegocioPage />);
    expect(screen.queryByText(/Evolução da carteira/)).toBeNull();
  });

  it('mostra os gauges da WIP VN (faturas e retails contra os objetivos)', () => {
    render(<NegocioPage />);
    expect(screen.getByText('Realização vs Objetivo')).toBeTruthy();
    expect(screen.getByText('Orçamento')).toBeTruthy();
    expect(screen.getAllByText('110%').length).toBeGreaterThan(0);
  });

  it('os gráficos do modo Entregas vêm colapsados em "Indicadores"', () => {
    render(<NegocioPage />);
    const botao = screen.getByRole('button', { name: 'Indicadores' });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Por vendedor')).toBeNull();
    expect(screen.queryByText('Método de pagamento')).toBeNull();
    // A realização e a tabela de negócios continuam visíveis.
    expect(screen.getByText('Realização vs Objetivo')).toBeTruthy();
    expect(screen.getByText(/Negócios do período/)).toBeTruthy();
    abrirIndicadores();
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    ['Por vendedor', 'Por modelo', 'Método de pagamento'].forEach(t => expect(screen.getByText(t)).toBeTruthy());
  });

  it('a ponte leva aos sub-tabs Produção (entradas) e Carteira (carteira no fim)', () => {
    render(<NegocioPage />);
    expect(screen.getByText('Entradas').closest('a')?.getAttribute('href')).toBe('/negocio/producao');
    expect(screen.getByText('Carteira no fim').closest('a')?.getAttribute('href')).toBe('/negocio/carteira');
    // Já não há modos dentro das Entregas.
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('barra de meses: mês atual por omissão, sem meses futuros; Shift+seta estica o período', () => {
    render(<NegocioPage />);
    expect(screen.getByRole('button', { name: 'Dez' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Mês atual' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Ano seguinte' })).toHaveProperty('disabled', true);
    // Nov–Dez: entra também n1 e n2 em novembro → 3 entradas, início = h1 + h2 = 2.
    fireEvent.keyDown(screen.getByRole('button', { name: 'Dez' }), { key: 'ArrowLeft', shiftKey: true });
    expect(screen.getByText('Nov – Dez 2026')).toBeTruthy();
    expect(within(caixa('Entradas')).getByText('3')).toBeTruthy();
    expect(within(caixa('Carteira no início')).getByText('2')).toBeTruthy();
  });

  it('o ano anterior não tem meses futuros e o trimestre escolhe-se por baixo', () => {
    render(<NegocioPage />);
    fireEvent.click(screen.getByRole('button', { name: '4.º trimestre' }));
    expect(screen.getByText('Out – Dez 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trimestre atual' }).getAttribute('aria-pressed')).toBe('true');
    // Sem dados antes de 2026: não se recua o ano.
    expect(screen.getByRole('button', { name: 'Ano anterior' })).toHaveProperty('disabled', true);
  });

  it('a tabela tem as colunas da WIP VN', () => {
    render(<NegocioPage />);
    ['Resp', 'Status', 'Versão', '198', 'Pag', 'Bizagi', 'Encomenda', 'Chassis', 'Data Fecho', 'Data Retail', 'Data Fatura', 'Lead CME']
      .forEach(h => expect(screen.getAllByRole('columnheader', { name: new RegExp(`^${h}`) }).length).toBeGreaterThan(0));
  });

  it('clicar num estado no gráfico filtra a página toda', () => {
    render(<NegocioPage />);
    // Dezembro: n1 entregue + n2 em matrícula.
    abrirIndicadores();
    expect(screen.getByText(/Negócios do período \(2\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Matrícula' }));
    expect(screen.getByText(/Negócios do período \(1\)/)).toBeTruthy();
    expect(screen.getByText('Estado: Matrícula')).toBeTruthy();
    // A ponte também responde: só n2 (matrícula) entra no início de dezembro, e não sai.
    expect(within(caixa('Entregas')).getByText('0')).toBeTruthy();
    fireEvent.click(screen.getByText('Limpar tudo'));
    expect(screen.getByText(/Negócios do período \(2\)/)).toBeTruthy();
  });

  it('o gráfico por vendedor usa "Retail" (e não "Entregue")', () => {
    render(<NegocioPage />);
    abrirIndicadores();
    expect(screen.getByRole('button', { name: 'Retail' })).toBeTruthy();
    expect(screen.queryByText('Entregue')).toBeNull();
  });

  it('gauges QoR e BEV contra os objetivos próprios', () => {
    render(<NegocioPage />);
    // n1 é retail QoR e BEV em dezembro: QoR 1/2 = 50%, BEV 1/4 = 25%.
    expect(screen.getAllByText('QoR').length).toBeGreaterThan(0);
    expect(screen.getAllByText('BEV').length).toBeGreaterThan(0);
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('25%')).toBeTruthy();
  });

  it('cartões QoR / BEV / M da WIP: contam e filtram a página', () => {
    render(<NegocioPage />);
    abrirIndicadores();
    // Dezembro (entregas): n1 (QoR e BEV) e n2 → QoR 1 de 2.
    const qor = screen.getAllByText('QoR').map(e => e.closest('div.cursor-pointer')).find(Boolean) as HTMLElement;
    expect(within(qor).getByText('1')).toBeTruthy();
    expect(within(qor).getByText('50% do total')).toBeTruthy();
    fireEvent.click(qor);
    expect(screen.getByRole('button', { name: /Limpar filtro QoR/ })).toBeTruthy();
    expect(screen.getByText(/Negócios do período \(1\)/)).toBeTruthy();
  });

  it('o método de pagamento filtra a página', () => {
    render(<NegocioPage />);
    abrirIndicadores();
    fireEvent.click(screen.getByRole('button', { name: /^PP/ }));
    expect(screen.getByText('Pagamento: PP')).toBeTruthy();
    expect(screen.getByText(/Negócios do período \(1\)/)).toBeTruthy();
  });

  it('clicar numa linha abre o editor do negócio', () => {
    render(<NegocioPage />);
    fireEvent.click(screen.getAllByTitle('Clicar para editar')[0]);
    expect(openEditor).toHaveBeenCalled();
  });
});

describe('Negócio VN · quadro de objetivos', () => {
  const abrir = () => fireEvent.click(screen.getByRole('button', { name: 'Objetivos por mês' }));

  it('vem colapsado dentro da Realização vs Objetivo', () => {
    render(<NegocioPage />);
    const botao = screen.getByRole('button', { name: 'Objetivos por mês' });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('rowheader', { name: 'NF / 298' })).toBeNull();
    abrir();
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('columnheader', { name: 'Dez 26*' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'NF / 298' })).toBeTruthy();
    abrir();
    expect(screen.queryByRole('rowheader', { name: 'NF / 298' })).toBeNull();
  });

  it('com vários meses tem uma coluna por mês e o total', () => {
    render(<NegocioPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Trimestre atual' }));
    abrir();
    ['Out 26', 'Nov 26', 'Dez 26*', 'Total'].forEach(h => expect(screen.getByRole('columnheader', { name: h })).toBeTruthy());
  });
});
