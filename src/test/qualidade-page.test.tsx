import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({ canEdit: () => true, isAdmin: true }),
}));

const hoje = new Date();
const iso = (dias: number) => { const d = new Date(hoje); d.setDate(d.getDate() + dias); return d.toISOString(); };
const base = {
  descricao: null, tema: 'sst', origem: 'pedido_interno', local: 'Aveiro', marca: null, gestora: 'Gestora A', prioridade: 'normal',
  evidencia_exigida: false, evidencia_url: null, custo: null, auditoria_id: null, ocorrencia_id: null, fechada_em: null,
  criada_por: null, created_at: iso(-30), updated_at: iso(-1),
};

vi.mock('@/lib/qualidade', async importOriginal => {
  const real = await importOriginal<typeof import('@/lib/qualidade')>();
  return {
    ...real,
    listAcoes: vi.fn(async () => [
      { ...base, id: '1', titulo: 'Ação atrasada', responsavel: 'Ana', estado: 'aberta', prazo: iso(-3).slice(0, 10), ultimo_ponto_em: iso(-1) },
      { ...base, id: '2', titulo: 'Ação parada', responsavel: 'Rui', estado: 'em_curso', prazo: null, ultimo_ponto_em: iso(-20), evidencia_exigida: true },
    ]),
    listAuditorias: vi.fn(async () => [
      { id: 'a1', data: iso(-10).slice(0, 10), tipo: 'kaizen_n1', equipa: 'Equipa A', local: null, resultado: 80, maturidade: 'Autónomo', obs: null, criada_por: null, created_at: '', updated_at: '' },
    ]),
    listOcorrenciasResumo: vi.fn(async () => []),
  };
});

import QualidadePage from '@/pages/QualidadePage';

describe('QualidadePage', () => {
  it('mostra os KPIs e as ações, e troca para Supervisão e Auditorias', async () => {
    render(<QualidadePage />);
    expect(await screen.findByText('Ação atrasada')).toBeInTheDocument();
    expect(screen.getByText('Ação parada')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Supervisão/ }));
    expect(await screen.findByText('Por responsável')).toBeInTheDocument();
    expect(screen.getByText('À espera de evidência para a marca')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Auditorias/ }));
    expect(await screen.findByText('Evolução por equipa')).toBeInTheDocument();
    expect(screen.getByText('Equipa A · Kaizen N1')).toBeInTheDocument();
  });
});
