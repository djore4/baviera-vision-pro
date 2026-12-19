import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/* Tab Agenda: blocos sem data de fim, setas para ajustar início/fim e aviso de conflitos. */

const { db, gravar, toast } = vi.hoisted(() => ({
  db: { reservas: [] as unknown[] },
  gravar: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/App', () => ({ useAuth: () => ({ session: { user: { email: 'ana@x.pt' } } }) }));
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({
    isAdmin: false, me: { nome: 'Ana', local: ['Aveiro'] }, effectiveEmail: 'ana@x.pt', capabilities: {},
    canView: () => true, canEdit: (t: string) => t === 'agenda',
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/lib/agenda', async (orig) => {
  const real = await orig<typeof import('@/lib/agenda')>();
  return {
    ...real,
    carregarViaturasAgenda: async () => [{ chassis: 'C1', matricula: 'AA00BB', modelo: 'X1', versao: 'sDrive18d' }],
    carregarResponsaveis: async () => [{ nome: 'Ana', email: 'ana@x.pt' }],
    carregarPessoasAgenda: async () => [],
    carregarReservas: async () => db.reservas,
    carregarReservasViatura: async () => db.reservas,
    gravarReserva: (...a: unknown[]) => gravar(...a),
  };
});

import AgendaPage from '@/pages/AgendaPage';
import { HORA_INI, paraInputLocal, segundaDaSemana, slotParaData, somaDias, type Reserva } from '@/lib/agenda';

// jsdom: sem PointerEvent nem captura de ponteiro.
if (!('PointerEvent' in window)) {
  class PE extends MouseEvent { pointerId = 1; pointerType = 'mouse'; }
  vi.stubGlobal('PointerEvent', PE);
}
Element.prototype.setPointerCapture = () => {};

const seg = segundaDaSemana(new Date());
const as = (h: number) => slotParaData(seg, h - HORA_INI);
const reserva = (id: string, de: Date, ate: Date | null, nome: string): Reserva => ({
  id, chassis: 'C1', inicio: de.toISOString(), fim: ate?.toISOString() ?? null, fim_efetivo: ate?.toISOString() ?? null,
  tipo: 'interno', responsavel_nome: nome, responsavel_email: null, cliente_nome: null, notas: null,
  created_by: null, updated_by: null, created_at: '', updated_at: '',
});
const SLOT_W = 22; // vista Semana no desktop
const xDe = (h: number) => (h - HORA_INI) * SLOT_W; // segunda-feira, primeiro dia da janela

beforeEach(() => { gravar.mockReset(); gravar.mockResolvedValue(undefined); toast.error.mockReset(); });

describe('tab Agenda: datas flexíveis', () => {
  it('bloco sem data de fim mostra "sem fim" e tem seta para marcar o fim', async () => {
    db.reservas = [reserva('x', as(10), null, 'Rui')];
    render(<AgendaPage />, { wrapper: MemoryRouter });
    expect((await screen.findAllByText(/Rui · sem fim/)).length).toBeGreaterThan(0);
    expect(screen.getAllByTitle('Arrasta para marcar o fim')).toHaveLength(1);
    expect(screen.getAllByTitle('Arrasta para mudar o início')).toHaveLength(1);
  });

  it('arrastar o fim por cima de outra marcação avisa e aceita o período livre', async () => {
    db.reservas = [reserva('x', as(10), as(12), 'Rui'), reserva('y', as(14), as(16), 'Zé')];
    render(<AgendaPage />, { wrapper: MemoryRouter });
    await screen.findByText('Rui');
    const seta = screen.getAllByTitle('Arrasta para mudar o fim')[0];
    fireEvent.pointerDown(seta, { button: 0, clientX: xDe(12) });
    fireEvent.pointerMove(seta, { clientX: xDe(15) });
    fireEvent.pointerUp(seta, { clientX: xDe(15) });

    expect(await screen.findByText('Já existe uma marcação neste período')).toBeTruthy();
    expect(screen.getByText(/tem a viatura de/).textContent).toContain('Zé');
    fireEvent.click(screen.getByRole('button', { name: /Aceitar período livre/ }));
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    const [id, input] = gravar.mock.calls[0] as [string, { inicio: string; fim: string }];
    expect(id).toBe('x');
    expect(input.inicio).toBe(as(10).toISOString());
    expect(input.fim).toBe(as(14).toISOString()); // cortado no início da marcação do Zé
  });

  it('arrastar o início sem conflitos grava logo', async () => {
    db.reservas = [reserva('x', as(10), as(12), 'Rui')];
    render(<AgendaPage />, { wrapper: MemoryRouter });
    await screen.findByText('Rui');
    const seta = screen.getByTitle('Arrasta para mudar o início');
    fireEvent.pointerDown(seta, { button: 0, clientX: xDe(10) });
    fireEvent.pointerMove(seta, { clientX: xDe(9.5) });
    fireEvent.pointerUp(seta, { clientX: xDe(9.5) });
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    const [, input] = gravar.mock.calls[0] as [string, { inicio: string; fim: string }];
    expect(input.inicio).toBe(new Date(as(9).getTime() + 30 * 60_000).toISOString());
    expect(input.fim).toBe(as(12).toISOString());
  });

  it('nova reserva sem data de fim por cima de um empréstimo sem fim: pede para aceitar', async () => {
    db.reservas = [reserva('x', as(10), null, 'Rui')];
    render(<AgendaPage />, { wrapper: MemoryRouter });
    await screen.findAllByText(/Rui · sem fim/);
    fireEvent.click(screen.getByRole('button', { name: 'Nova reserva' }));
    // Início na terça às 11h (depois do início do empréstimo do Rui), sem data de fim.
    fireEvent.change(await screen.findByLabelText('Início'), { target: { value: paraInputLocal(slotParaData(somaDias(seg, 1), 2)) } });
    fireEvent.click(screen.getByLabelText('Sem data de fim'));
    fireEvent.click(screen.getByRole('button', { name: /Gravar/ }));
    expect(await screen.findByText('Atenção a outra marcação')).toBeTruthy();
    expect(screen.getByText(/sem data de fim\. Com esta marcação, tem de a devolver/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Aceitar e gravar/ }));
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    expect((gravar.mock.calls[0][1] as { fim: string | null }).fim).toBeNull();
  });
});
