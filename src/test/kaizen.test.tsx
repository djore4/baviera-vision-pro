import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ControlRecord } from '@/types/data';

/* Permissões e resumo controlados por teste. */
let visiveis = new Set<string>();
let atrasadas = 0;
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/App', () => ({ useAuth: () => ({ session: null }) }));
vi.mock('@/contexts/DataContext', () => ({ useData: () => ({ error: null, data: null }) }));
vi.mock('@/contexts/ProspecContext', () => ({ useProspec: () => ({ overdue: 0 }) }));
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({ canView: (t: string) => visiveis.has(t), isAdmin: false }),
}));
vi.mock('@/hooks/useKaizen', () => ({
  useResumoLeadsCme: () => (visiveis.has('leads-cme') ? { total: 5, atrasada: atrasadas, abrir: 1, aguarda: 0, semPrevisao: 0, abertas: 2 } : null),
}));
vi.mock('@/components/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/components/UserMenu', () => ({ UserMenu: () => null }));
vi.mock('@/components/ViewAsBanner', () => ({ ViewAsBanner: () => null }));
vi.mock('@/components/InstallBanner', () => ({ InstallBanner: () => null }));
vi.mock('@/components/CartaoGoReminder', () => ({ CartaoGoReminder: () => null }));

import { AppLayout } from '@/components/AppLayout';
import { KaizenIndex, KaizenLayout } from '@/components/kaizen/KaizenLayout';
import { KAIZEN_LEGACY_PATHS, KAIZEN_TAB_KEYS, PERMISSION_TABS, TABS } from '@/lib/permissions';
import { resumoEscalaDia, resumoLeadsKaizen, resumoMultasCiclo } from '@/lib/kaizen';

beforeEach(() => { visiveis = new Set(); atrasadas = 0; });

describe('Kaizen: registo de tabs', () => {
  it('os três sub-tabs vivem em /kaizen/… e continuam atribuíveis na matriz (a RLS usa as chaves)', () => {
    for (const k of KAIZEN_TAB_KEYS) {
      expect(TABS.find(t => t.key === k)?.path).toBe(`/kaizen/${k}`);
      expect(PERMISSION_TABS.some(t => t.key === k)).toBe(true);
    }
    expect(TABS.some(t => t.key === 'kaizen')).toBe(false); // agrupador, não é permissão
  });

  it('a Ficha de Margem fica fora do Kaizen', () => {
    expect(KAIZEN_TAB_KEYS).not.toContain('ficha-margem');
    expect(TABS.find(t => t.key === 'ficha-margem')?.path).toBe('/ficha-margem');
  });

  it('os caminhos antigos redirecionam para os novos', () => {
    expect(KAIZEN_LEGACY_PATHS).toEqual({
      '/leads-cme': '/kaizen/leads-cme', '/multas': '/kaizen/multas', '/escala': '/kaizen/escala',
      '/vendedores': '/kaizen/vendedores',
    });
  });
});

describe('Kaizen: barra lateral', () => {
  it('um só item KAIZEN no lugar dos três, com o contador de leads atrasadas', () => {
    visiveis = new Set(['ficha-margem', 'leads-cme', 'multas', 'escala']);
    atrasadas = 4;
    render(<MemoryRouter><AppLayout>x</AppLayout></MemoryRouter>);
    expect(screen.getAllByText('KAIZEN')).toHaveLength(1);
    expect(screen.queryByText('MULTAS')).toBeNull();
    expect(screen.queryByText('LEADS CME')).toBeNull();
    expect(screen.queryByText('ESCALA')).toBeNull();
    expect(screen.getByTitle('4 leads CME atrasadas').textContent).toBe('4');
    expect(screen.getByText('KAIZEN').closest('a')?.getAttribute('href')).toBe('/kaizen');
  });

  it('aparece a quem vê só um dos sub-tabs, e não aparece a quem não vê nenhum', () => {
    visiveis = new Set(['multas']);
    const { unmount } = render(<MemoryRouter><AppLayout>x</AppLayout></MemoryRouter>);
    expect(screen.getAllByText('KAIZEN')).toHaveLength(1);
    unmount();
    visiveis = new Set(['ficha-margem']);
    render(<MemoryRouter><AppLayout>x</AppLayout></MemoryRouter>);
    expect(screen.queryByText('KAIZEN')).toBeNull();
  });
});

describe('Kaizen: página', () => {
  it('mostra só os sub-tabs a que a pessoa tem acesso', () => {
    visiveis = new Set(['multas', 'escala']);
    render(<MemoryRouter><KaizenLayout atual="multas">conteúdo</KaizenLayout></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Kaizen' });
    expect(nav.textContent).toBe('MultasEscala');
    expect(within(nav).getByText('Multas').closest('a')?.getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByText('Escala').closest('a')?.getAttribute('aria-current')).toBeNull();
    expect(screen.queryByText('Multas do ciclo')).toBeNull();
    expect(screen.getByText('conteúdo')).toBeTruthy();
  });

  it('o sub-tab Leads CME mostra o mesmo contador de atrasadas que o item KAIZEN', () => {
    visiveis = new Set(['bizagi', 'leads-cme']);
    atrasadas = 3;
    render(<MemoryRouter><KaizenLayout atual="bizagi">x</KaizenLayout></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'Kaizen' });
    const leads = within(nav).getByText('Leads CME').closest('a')!;
    expect(within(leads).getByLabelText('3 leads CME atrasadas').textContent).toBe('3');
    expect(within(nav).getByText('Bizagi').closest('a')!.textContent).toBe('Bizagi');
  });

  it('sem atrasadas não há contador no sub-tab', () => {
    visiveis = new Set(['leads-cme']);
    render(<MemoryRouter><KaizenLayout atual="leads-cme">x</KaizenLayout></MemoryRouter>);
    expect(screen.getByRole('navigation', { name: 'Kaizen' }).textContent).toBe('Leads CME');
  });

  it('o seletor mostra Bizagi | Leads CME | Multas | Escala | Performance, por esta ordem, a quem vê os cinco', () => {
    visiveis = new Set(['bizagi', 'leads-cme', 'multas', 'escala', 'vendedores']);
    render(<MemoryRouter><KaizenLayout atual="escala">x</KaizenLayout></MemoryRouter>);
    const links = within(screen.getByRole('navigation', { name: 'Kaizen' })).getAllByRole('link');
    expect(links.map(a => a.textContent)).toEqual(['Bizagi', 'Leads CME', 'Multas', 'Escala', 'Performance']);
    expect(links.map(a => a.getAttribute('href'))).toEqual(['/kaizen/bizagi', '/kaizen/leads-cme', '/kaizen/multas', '/kaizen/escala', '/kaizen/vendedores']);
  });

  it('/kaizen abre o primeiro sub-tab acessível', () => {
    visiveis = new Set(['escala', 'multas']);
    render(
      <MemoryRouter initialEntries={['/kaizen']}>
        <Routes>
          <Route path="/kaizen" element={<KaizenIndex />} />
          <Route path="/kaizen/multas" element={<p>multas</p>} />
          <Route path="/kaizen/escala" element={<p>escala</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('multas')).toBeTruthy();
  });

  it('um favorito antigo (/leads-cme) chega ao sub-tab novo', () => {
    render(
      <MemoryRouter initialEntries={['/leads-cme']}>
        <Routes>
          {Object.entries(KAIZEN_LEGACY_PATHS).map(([de, para]) => <Route key={de} path={de} element={<Navigate to={para} replace />} />)}
          <Route path="/kaizen/leads-cme" element={<p>leads</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('leads')).toBeTruthy();
  });
});

describe('Kaizen: cálculo do resumo', () => {
  const hoje = new Date(2026, 11, 3);
  const bev = (resp: string, enc: string, mes1: string) =>
    ({ bev: 1, status: 'Carteira', resp, enc, mes1 }) as ControlRecord;

  it('leads: o comercial vê as suas; sem comercial, todas', () => {
    const control = [bev('BR', 'E1', '2026/12'), bev('FS', 'E2', '2026/12'), bev('FS', 'E3', '2027/9')];
    const leads = new Map([['E3', { enc: 'E3', aberta_em: '2026-11-01', notas: null }]]);
    expect(resumoLeadsKaizen(control, leads, hoje, null)).toMatchObject({ total: 3, atrasada: 2, abertas: 1 });
    expect(resumoLeadsKaizen(control, leads, hoje, 'FS')).toMatchObject({ total: 2, atrasada: 1, abertas: 1 });
  });

  it('multas: só o ciclo em curso, com quem lidera', () => {
    const r = resumoMultasCiclo([
      { resp: 'BR', value: 10, cycle_id: 2 }, { resp: 'BR', value: 5, cycle_id: 2 },
      { resp: 'FS', value: 10, cycle_id: 2 }, { resp: 'FS', value: 99, cycle_id: 1 },
    ], 2);
    expect(r).toEqual({ total: 25, n: 3, topo: { resp: 'BR', total: 15 } });
    expect(resumoMultasCiclo([], 1)).toEqual({ total: 0, n: 0, topo: null });
  });

  it('escala: ausentes por motivo, stand e Genius', () => {
    expect(resumoEscalaDia({ FOLGAS: ['BR'], 'FÉRIAS': ['FS'], STAND: ['NC', 'PM'], Genius: ['JD'] })).toEqual({
      ausentes: [{ ini: 'BR', motivo: 'FOLGAS' }, { ini: 'FS', motivo: 'FÉRIAS' }], stand: ['NC', 'PM'], genius: ['JD'],
    });
  });
});
