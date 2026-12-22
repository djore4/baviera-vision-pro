import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('recharts', async () => {
  const React = await import('react');
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { ResponsiveContainer: Stub, AreaChart: Stub, Area: Stub, CartesianGrid: Stub, Tooltip: Stub, XAxis: Stub, YAxis: Stub, PieChart: Stub, Pie: Stub, Cell: Stub };
});

import CockpitPage from '@/pages/CockpitPage';
import { lerCockpit, moverPara } from '@/lib/cockpit';
import { ADMIN_ONLY_TAB_KEYS, PERMISSION_TABS } from '@/lib/permissions';

beforeEach(() => localStorage.clear());
const widgets = () => screen.getAllByRole('region').map(r => r.getAttribute('aria-label')).filter(l => l !== 'Adicionar widgets');
const clicar = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('Cockpit (protótipo)', () => {
  it('só para administradores e fora da matriz', () => {
    expect(ADMIN_ONLY_TAB_KEYS).toContain('cockpit');
    expect(PERMISSION_TABS.some(t => t.key === 'cockpit')).toBe(false);
  });

  it('abre já preenchido e avisa que os dados são fictícios', () => {
    render(<CockpitPage />);
    expect(widgets()).toHaveLength(6);
    expect(screen.getByText(/números e clientes são fictícios/)).toBeTruthy();
  });

  it('esconder, adicionar e ordenar ficam guardados', () => {
    const { unmount } = render(<CockpitPage />);
    clicar('Personalizar');
    clicar('Esconder O meu mix');
    clicar(/Próximas entregas/);
    clicar('Descer A minha meta');
    const depois = widgets();
    expect(depois[0]).toBe('As minhas tarefas');
    expect(depois).not.toContain('O meu mix');
    expect(depois[depois.length - 1]).toBe('Próximas entregas');
    unmount();
    render(<CockpitPage />);
    expect(widgets()).toEqual(depois);
  });

  it('escolher um cliente filtra as tarefas e liga-lhe as novas', () => {
    render(<CockpitPage />);
    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Cliente Bravo' }));
    const tarefas = screen.getByRole('region', { name: 'As minhas tarefas' });
    expect(within(tarefas).getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.change(within(tarefas).getByLabelText('Nova tarefa'), { target: { value: 'Ligar na quinta' } });
    fireEvent.click(within(tarefas).getByRole('button', { name: 'Adicionar tarefa' }));
    expect(within(tarefas).getAllByRole('checkbox')).toHaveLength(2);
    expect(lerCockpit(new Date()).tarefas.find(t => t.texto === 'Ligar na quinta')?.negocio).toBe('n2');
  });

  it('moverPara troca de posição nos dois sentidos; dados guardados estragados não partem a página', () => {
    expect(moverPara(['meta', 'notas', 'mix'], 'meta', 'mix')).toEqual(['notas', 'mix', 'meta']);
    expect(moverPara(['meta', 'notas', 'mix'], 'mix', 'meta')).toEqual(['mix', 'meta', 'notas']);
    localStorage.setItem('cockpit.prototipo.v1', '{estragado');
    expect(lerCockpit(new Date()).ordem).toHaveLength(6);
  });
});
