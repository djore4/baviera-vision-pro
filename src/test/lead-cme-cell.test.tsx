import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ControlRecord } from '@/types/data';

const gravar = vi.fn(async () => {});
const limpar = vi.fn(async () => {});
let podeEditar = true;
vi.mock('@/contexts/PermissionsContext', () => ({ usePermissions: () => ({ canEdit: (t: string) => t === 'leads-cme' && podeEditar }) }));
vi.mock('@/lib/leads-cme', async () => ({ ...(await vi.importActual<object>('@/lib/leads-cme')), gravarLeadCme: (...a: unknown[]) => gravar(...(a as [])), limparLeadCme: (...a: unknown[]) => limpar(...(a as [])) }));

import { LeadCmeCell } from '@/components/LeadCmeCell';

const rec = (o: Partial<ControlRecord> = {}) => ({ bev: 1, status: 'Carteira', enc: 'e1', mes1: '2099/12', ...o }) as ControlRecord;
const leads = new Map([['E1', { enc: 'E1', aberta_em: '2026-11-20', notas: null }]]);

describe('LeadCmeCell', () => {
  beforeEach(() => { gravar.mockClear(); limpar.mockClear(); podeEditar = true; });

  it('só os BEV têm lead; sem ENC não há associação', () => {
    const { rerender } = render(<LeadCmeCell record={rec({ bev: 0 })} leads={new Map()} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    rerender(<LeadCmeCell record={rec({ enc: ' ' })} leads={new Map()} />);
    expect(screen.getByText('sem ENC')).toBeInTheDocument();
  });

  it('com lead mostra a data de abertura e permite limpar', () => {
    render(<LeadCmeCell record={rec()} leads={leads} />);
    expect(screen.getByText(/20\/11\/2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Limpar a data da lead'));
    expect(limpar).toHaveBeenCalledWith('E1');
  });

  it('sem lead mostra "Por abrir" e marca como aberta hoje', async () => {
    render(<LeadCmeCell record={rec()} leads={new Map()} />);
    expect(screen.getByText('Por abrir')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Marcar a lead como aberta hoje'));
    await waitFor(() => expect(gravar).toHaveBeenCalledWith('E1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)));
  });

  it('quem só consulta não vê botões; retail entregue sem lead mostra —', () => {
    podeEditar = false;
    const { rerender } = render(<LeadCmeCell record={rec()} leads={new Map()} />);
    expect(screen.queryByLabelText('Marcar a lead como aberta hoje')).not.toBeInTheDocument();
    rerender(<LeadCmeCell record={rec({ status: 'Retail' })} leads={new Map()} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
