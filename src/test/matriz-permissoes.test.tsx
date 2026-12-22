/* Guarda da matriz de permissões (tab Utilizadores → Funções).
 *
 * Um tab que não aparece na matriz não se consegue atribuir a ninguém. Isto já aconteceu
 * (Multas, ao ficar `adminOnly`/arquivado), por isso:
 *  1. a lista de tabs FORA da matriz é fixa e tem de ser alterada aqui, de propósito;
 *  2. a matriz realmente renderizada mostra todos os restantes tabs, cada um na sua área.
 * Se este teste falhar ao mexer em permissions.ts, não é um falso alarme: confirma que o
 * tab deve mesmo deixar de ser atribuível antes de atualizar a lista. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import type { AppRole } from '@/lib/permissions';

vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({ capabilities: { lavagemGranular: true, eotGranular: true, eotResponsaveis: true, viaturasLocal: true, demosPrecos: true, demosGestao: true, demosReservas: true } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { RolesPanel } from '@/components/users/RolesPanel';
import { AREAS, TABS, PERMISSION_TABS } from '@/lib/permissions';

/* Tabs que NÃO se atribuem na matriz, por decisão (arrumados no Arquivo ou só de admin). */
const FORA_DA_MATRIZ_DE_PROPOSITO = ['carteira', 'cockpit', 'database', 'emprestimos', 'escala-repsol', 'logs', 'pendentes', 'producao', 'prospecao', 'retails', 'utilizadores'];

/* Tabs que TÊM de ser atribuíveis (pedido explícito do negócio): não podem sair da matriz. */
const OBRIGATORIOS_NA_MATRIZ = ['painel', 'multas', 'marketing', 'objetivos', 'end-of-term', 'demos', 'lavagem'];

const roles: AppRole[] = [{ name: 'Comercial', is_admin: false, permissions_matriz: {} }];

describe('matriz de permissões', () => {
  it('só ficam fora da matriz os tabs listados de propósito', () => {
    const fora = TABS.filter(t => !PERMISSION_TABS.some(p => p.key === t.key)).map(t => t.key).sort();
    expect(fora).toEqual(FORA_DA_MATRIZ_DE_PROPOSITO);
  });

  it('os tabs obrigatórios estão sempre na matriz', () => {
    for (const k of OBRIGATORIOS_NA_MATRIZ) {
      expect(PERMISSION_TABS.some(t => t.key === k), `${k} saiu da matriz`).toBe(true);
    }
  });

  it('a matriz renderizada mostra cada tab na sua área (Multas em Vendas VN)', () => {
    render(<RolesPanel roles={roles} users={[]} loading={false} onSaved={async () => {}} />);
    for (const area of AREAS) {
      const tabs = PERMISSION_TABS.filter(t => t.area === area.key);
      if (tabs.length === 0) continue;
      const bloco = screen.getAllByRole('heading', { level: 4 }).find(h => h.textContent?.startsWith(area.label))!.closest('tbody') as HTMLElement;
      expect(bloco, `área ${area.label}`).toBeTruthy();
      for (const t of tabs) {
        // Um tab que vive dentro de outro na barra lateral (Demos · Agenda) aparece indentado só com o seu nome.
        const texto = t.navParent ? t.label.split(' · ').pop()! : t.label;
        expect(within(bloco).getAllByText(texto).length, `${t.label} em ${area.label}`).toBeGreaterThan(0);
      }
    }
    const vn = screen.getAllByRole('heading', { level: 4 }).find(h => h.textContent?.startsWith('Vendas VN'))!.closest('tbody') as HTMLElement;
    expect(within(vn).getByText('Multas')).toBeTruthy();
  });

  it('segue a barra lateral: os sub-tabs do Kaizen ficam juntos por baixo de "Kaizen" e a Agenda por baixo das Demos', () => {
    render(<RolesPanel roles={roles} users={[]} loading={false} onSaved={async () => {}} />);
    const vn = screen.getAllByRole('heading', { level: 4 }).find(h => h.textContent?.startsWith('Vendas VN'))!.closest('tbody') as HTMLElement;
    const linhas = Array.from(vn.querySelectorAll('tr')).map(tr => tr.querySelector('td')?.textContent?.trim());
    const i = linhas.indexOf('Kaizen');
    expect(i).toBeGreaterThan(0);
    expect(linhas.slice(i + 1, i + 6)).toEqual(['Bizagi', 'Leads CME', 'Multas', 'Escala', 'Performance']);
    expect(linhas.slice(0, 4)).toEqual(['Vendas VN', 'Diário', 'Negócios', 'Funil']);
    expect(linhas[linhas.indexOf('Demos') + 1]).toBe('Agenda');
  });
});
