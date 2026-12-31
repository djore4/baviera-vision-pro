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
  rec({ id: 'n2', status: 'Matricula', neg: d('2026-11-10'), mes1: '2026/12', ret: 1, week198: 'P' }),// entra nov, por entregar em dez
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
  return { ResponsiveContainer: Stub, PieChart: Stub, Pie: Stub, Cell: Stub, Tooltip: Stub, BarChart: Stub, Bar: Stub, XAxis: Stub, YAxis: Stub, CartesianGrid: Stub, LabelList: Stub };
});
vi.mock('@/hooks/useLeadsCme', () => ({ useLeadsCme: () => null }));

import { MemoryRouter } from 'react-router-dom';
import NegocioPageBase from '@/pages/NegocioPage';
import { reporPeriodoNegocio } from '@/lib/periodo-meses';

const NegocioPage = () => <MemoryRouter><NegocioPageBase /></MemoryRouter>;

/** Os gráficos do modo Entregas estão colapsados em "Indicadores". */
const abrirIndicadores = () => fireEvent.click(screen.getByRole('button', { name: 'Indicadores' }));

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d('2026-12-15')); reporPeriodoNegocio(); });
afterEach(() => vi.useRealTimers());

describe('Negócio VN', () => {
  it('sem a ponte da carteira nem a nota do eixo', () => {
    render(<NegocioPage />);
    expect(screen.queryByText('Carteira no início')).toBeNull();
    expect(screen.queryByText(/^Eixo:/)).toBeNull();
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
    expect(screen.queryByText('Por modelo')).toBeNull();
    expect(screen.queryByText('Método de pagamento')).toBeNull();
    // A realização e a tabela de negócios continuam visíveis.
    expect(screen.getByText('Realização vs Objetivo')).toBeTruthy();
    expect(screen.getByText(/Negócios do período/)).toBeTruthy();
    abrirIndicadores();
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    ['Por modelo', 'Método de pagamento', 'Garantia'].forEach(t => expect(screen.getByText(t)).toBeTruthy());
  });

  it('barra de meses: mês atual por omissão; Shift+seta estica o período', () => {
    render(<NegocioPage />);
    expect(screen.getByRole('button', { name: 'Dez' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Mês atual' }).getAttribute('aria-pressed')).toBe('true');
    // Dezembro: n1 entregue + n2 por entregar. Nov–Dez junta h1 (retail em novembro).
    expect(screen.getByText(/Negócios do período \(2\)/)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Dez' }), { key: 'ArrowLeft', shiftKey: true });
    expect(screen.getByText('Nov – Dez 2026')).toBeTruthy();
    expect(screen.getByText(/Negócios do período \(3\)/)).toBeTruthy();
  });

  it('meses seguintes: chega até ao último mês com entregas previstas na Carteira', () => {
    render(<NegocioPage />);
    const seguinte = screen.getByRole('button', { name: 'Ano seguinte' });
    expect(seguinte).toHaveProperty('disabled', false);
    fireEvent.click(seguinte);
    // n3 previsto para março de 2027 é o último: Dez 2027 não existe, fica em Mar 2027.
    expect(screen.getByText('Mar 2027')).toBeTruthy();
    expect(screen.getByText(/Negócios do período \(1\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abr (futuro)' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Fev (previsão)' }), { detail: 0 });
    expect(screen.getByText('Fev 2027')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ano seguinte' })).toHaveProperty('disabled', true);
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
    fireEvent.click(screen.getByRole('button', { name: 'Matrícula (1)' }));
    expect(screen.getByText(/Negócios do período \(1\)/)).toBeTruthy();
    expect(screen.getByText('Estado: Matrícula')).toBeTruthy();
    fireEvent.click(screen.getByText('Limpar tudo'));
    expect(screen.getByText(/Negócios do período \(2\)/)).toBeTruthy();
  });

  it('Status por Responsável à vista (como na WIP VN), sem a frase das viaturas por entregar', () => {
    render(<NegocioPage />);
    expect(screen.getByText('Status por Responsável')).toBeTruthy();
    expect(screen.queryByText(/ainda por entregar em/)).toBeNull();
  });

  it('sem os 4 cartões de resumo (redundantes com o Status e os gauges)', () => {
    render(<NegocioPage />);
    expect(screen.queryByText('Por entregar no período')).toBeNull();
    expect(screen.queryByText('Em matrícula')).toBeNull();
    expect(screen.queryByText(/Retails para objetivo/)).toBeNull();
  });

  it('legenda do Status com o contador de cada série; sem Retails/Faturas no topo', () => {
    render(<NegocioPage />);
    ['Retail (1)', 'Matrícula (1)', 'Carteira (0)'].forEach(n => expect(screen.getByRole('button', { name: n })).toBeTruthy());
    expect(screen.queryByTitle('Retails: atual / previsão')).toBeNull();
    expect(screen.queryByTitle('Faturas: atual / previsão')).toBeNull();
  });

  it('o gauge QoR escreve "QoR" (não fica "QOR" com as maiúsculas do título)', () => {
    render(<NegocioPage />);
    const qor = screen.getAllByText('QoR').find(e => e.classList.contains('normal-case'));
    expect(qor).toBeTruthy();
  });

  it('previsões com a % do objetivo entre parênteses', () => {
    render(<NegocioPage />);
    // Retails: previsão 2 (n1 + n2) contra BMW 2 → 100%; BEV: 1 de 4 → 25%.
    expect(screen.getAllByText('(100%)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('(25%)').length).toBeGreaterThan(0);
  });

  it('filtros (P) em parque e (R) com retoma na barra do período', () => {
    render(<NegocioPage />);
    const p = screen.getByRole('button', { name: 'Viaturas em parque' });
    const r = screen.getByRole('button', { name: 'Negócios com retoma' });
    expect(p.textContent).toBe('(P)1');
    expect(r.textContent).toBe('(R)1');
    fireEvent.click(r);
    expect(r.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Com retoma (R)')).toBeTruthy();
    expect(screen.getByText(/Negócios do período \(1\)/i)).toBeTruthy();
    fireEvent.click(r);
    expect(screen.queryByText('Com retoma (R)')).toBeNull();
  });

  it('contador Gar / nGar filtra a página', () => {
    render(<NegocioPage />);
    abrirIndicadores();
    fireEvent.click(screen.getByTitle('Negócios garantidos'));
    expect(screen.getByText('Garantia: GAR')).toBeTruthy();
  });

  it('o gráfico por vendedor usa "Retail" (e não "Entregue")', () => {
    render(<NegocioPage />);
    abrirIndicadores();
    expect(screen.getByRole('button', { name: 'Retail (1)' })).toBeTruthy();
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
