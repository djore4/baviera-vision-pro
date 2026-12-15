import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ControlRecord } from '@/types/data';

const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  status: 'Carteira', neg: new Date(), mes1: '', resp: 'BR', cliente: 'Cliente', type: '', biz: '', enc: '1',
  chas: '', mat: '', model: 'X1', version: '', gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, csc: 0, ret: 0, fin: '',
  week198: '', dmat: null, date298: null, dfat: null, obs: '', ...over,
});
const control = [
  rec({ resp: 'PM', cliente: 'Ana' }), rec({ resp: 'PM', cliente: 'Rui' }),
  rec({ resp: 'BR', cliente: 'Eva' }), rec({ resp: 'NC', cliente: 'Zé', biz: '123' }),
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

  it('o administrador vê todos os pendentes, sem filtros, e o gráfico não filtra', () => {
    admin = true;
    render(<BizagiPage />);
    expect(clientes()).toHaveLength(3);
    expect(screen.queryByRole('group', { name: 'Responsável' })).toBeNull();
    expect(screen.queryByPlaceholderText(/Cliente, ENC/)).toBeNull();
    fireEvent.click(screen.getByTitle(/^PM:/));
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
