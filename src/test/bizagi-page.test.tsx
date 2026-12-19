import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ControlRecord } from '@/types/data';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: 'Carteira', neg: new Date(), mes1: '', resp: 'BR', cliente: 'Cliente', type: '', biz: '', enc: '1',
  chas: '', mat: '', model: 'X1', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, mpa: 0, gkl: 0, csc: 0, ret: 0, fin: '',
  week198: '', dmat: null, date298: null, dfat: null, obs: '', ...over,
});
const diasAtras = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const control = [
  rec({ resp: 'PM', cliente: 'Ana', enc: '10', neg: diasAtras(40) }), rec({ resp: 'PM', cliente: 'Rui', enc: '9', neg: diasAtras(2) }),
  rec({ resp: 'BR', cliente: 'Eva', enc: '200', neg: diasAtras(20) }), rec({ resp: 'NC', cliente: 'Zé', biz: '123' }),
];

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/App', () => ({ useAuth: () => ({ session: null }) }));
vi.mock('@/contexts/DataContext', () => ({ useData: () => ({ data: { control } }) }));
let admin = false;
vi.mock('@/contexts/PermissionsContext', () => ({ usePermissions: () => ({ me: { nome: 'Paulo Moreira' }, effectiveEmail: null, isAdmin: admin }) }));

import BizagiPage from '@/pages/BizagiPage';

const clientes = () => screen.getAllByRole('row').slice(1).map(r => r.children[1].textContent);

describe('Bizagi: gráfico por responsável', () => {
  beforeEach(() => { admin = false; });

  it('uma barra por responsável, do pior para o melhor, e só conta quem não tem Bizagi', () => {
    render(<BizagiPage />);
    fireEvent.click(screen.getByText(/^Todos/));
    const barras = screen.getAllByRole('button', { pressed: false }).filter(b => b.title.includes('sem Bizagi'));
    expect(barras.map(b => b.title.split(':')[0])).toEqual(['PM', 'BR']);
    expect(clientes()).toEqual(expect.arrayContaining(['Ana', 'Rui', 'Eva']));
    expect(clientes()).toHaveLength(3);
  });

  it('o comercial abre nos seus', () => {
    render(<BizagiPage />);
    expect(clientes().sort()).toEqual(['Ana', 'Rui']); // PM = Paulo Moreira
  });

  it('o administrador abre em todos, sem barra de filtros, mas o gráfico filtra', () => {
    admin = true;
    render(<BizagiPage />);
    expect(clientes()).toHaveLength(3);
    expect(screen.queryByRole('group', { name: 'Responsável' })).toBeNull();
    expect(screen.queryByPlaceholderText(/Cliente, ENC/)).toBeNull();
    fireEvent.click(screen.getByTitle(/^PM:/));
    expect(clientes().sort()).toEqual(['Ana', 'Rui']);
    fireEvent.click(screen.getByText('Ver todos'));
    expect(clientes()).toHaveLength(3);
  });

  it('clicar numa barra filtra a tabela; clicar de novo volta a todos', () => {
    render(<BizagiPage />);
    fireEvent.click(screen.getByText(/^Todos/));
    const pm = screen.getByTitle(/^PM:/);
    fireEvent.click(pm);
    expect(pm.getAttribute('aria-pressed')).toBe('true');
    expect(clientes().sort()).toEqual(['Ana', 'Rui']);
    fireEvent.click(pm);
    expect(clientes()).toHaveLength(3);
  });
});

describe('Bizagi: filtro por antiguidade na legenda', () => {
  beforeEach(() => { admin = true; });

  it('clicar num segmento da legenda filtra; combina com o responsável; clicar de novo tira', () => {
    render(<BizagiPage />);
    const ant = within(screen.getByRole('group', { name: 'Antiguidade' }));
    const atrasado = ant.getByRole('button', { name: /30\+ dias/ });
    fireEvent.click(atrasado);
    expect(atrasado.getAttribute('aria-pressed')).toBe('true');
    expect(clientes()).toEqual(['Ana']);
    fireEvent.click(screen.getByTitle(/^BR:/));
    expect(screen.getByText('Sem negócios neste filtro.')).toBeTruthy();
    fireEvent.click(screen.getByTitle(/^BR:/));
    fireEvent.click(atrasado);
    expect(clientes()).toHaveLength(3);
  });
});

describe('Bizagi: ordenar colunas', () => {
  beforeEach(() => { admin = true; });
  const cab = (nome: RegExp) => screen.getByRole('button', { name: nome });
  const th = (nome: RegExp) => cab(nome).closest('th')!;

  it('abre do fecho mais antigo para o mais recente', () => {
    render(<BizagiPage />);
    expect(clientes()).toEqual(['Ana', 'Eva', 'Rui']);
    expect(th(/Sem Bizagi há/).getAttribute('aria-sort')).toBe('descending');
  });

  it('clicar no cabeçalho ordena A→Z; de novo, Z→A', () => {
    render(<BizagiPage />);
    fireEvent.click(cab(/^Cliente/));
    expect(clientes()).toEqual(['Ana', 'Eva', 'Rui']);
    expect(th(/^Cliente/).getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(cab(/^Cliente/));
    expect(clientes()).toEqual(['Rui', 'Eva', 'Ana']);
    expect(th(/Sem Bizagi há/).getAttribute('aria-sort')).toBe('none');
  });

  it('ENC ordena como número e a data de fecho do mais antigo para o mais recente', () => {
    render(<BizagiPage />);
    fireEvent.click(cab(/^ENC/));
    expect(clientes()).toEqual(['Rui', 'Ana', 'Eva']); // 9, 10, 200
    fireEvent.click(cab(/^Data fecho/));
    expect(clientes()).toEqual(['Ana', 'Eva', 'Rui']);
  });
});
