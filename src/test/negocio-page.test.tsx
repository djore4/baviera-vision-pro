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
  rec({ id: 'n1', status: 'Retail', neg: d('2026-11-03'), mes1: '2026/12' }),   // entra nov, sai dez
  rec({ id: 'n2', status: 'Matricula', neg: d('2026-11-10'), mes1: '2026/12' }),// entra nov, por entregar em dez
  rec({ id: 'n3', status: 'Carteira', neg: d('2026-12-02'), mes1: '2027/03' }), // entra dez
];
const openEditor = vi.fn();

vi.mock('@/contexts/DataContext', () => ({
  useData: () => ({ data: { control: CONTROL, objetivosTotal: [{ mes: '2026/12', orcado: 4, range2: 2, range3: 3, real: 0 }], objetivosResp: [] } }),
}));
vi.mock('@/components/RecordEditor', () => ({ useRecordEditor: () => ({ openEditor }) }));

import NegocioPage from '@/pages/NegocioPage';

const caixa = (k: string) => screen.getByText(k).parentElement as HTMLElement;

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d('2026-12-15')); });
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

  it('a evolução começa no primeiro mês com data de negócio', () => {
    render(<NegocioPage />);
    expect(screen.getByText('Nov 26')).toBeTruthy();
    expect(screen.getByText(/Dez 26 \(até hoje\)/)).toBeTruthy();
  });

  it('o modo Carteira desliga o período e separa os herdados', () => {
    render(<NegocioPage />);
    fireEvent.click(screen.getByRole('tab', { name: /carteira/i }));
    expect(screen.getByRole('button', { name: 'Dez' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Herdados').previousElementSibling?.textContent).toBe('1');
  });

  it('clicar numa linha abre o editor do negócio', () => {
    render(<NegocioPage />);
    fireEvent.click(screen.getAllByTitle('Clicar para editar')[0]);
    expect(openEditor).toHaveBeenCalled();
  });
});
