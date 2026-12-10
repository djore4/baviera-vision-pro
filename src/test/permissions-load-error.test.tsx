import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { AppRole, AppUser } from '@/lib/permissions';

/* Falha a ler as permissões: não pode aparecer como "Sem acesso", e "Tentar de novo" recupera. */

const ROLES: AppRole[] = [{ name: 'Admin', is_admin: true }];
const USERS: AppUser[] = [{ id: 1, nome: 'A', email: 'a@x.pt', perfil: 'Admin', local: null, negocio: null, marca: null }];

const listRoles = vi.fn(async () => ROLES);
vi.mock('@/App', () => ({ useAuth: () => ({ session: { user: { email: 'a@x.pt' } } }) }));
vi.mock('@/lib/permissions', async orig => ({
  ...(await orig<typeof import('@/lib/permissions')>()),
  listRoles: () => listRoles(),
  listUsers: vi.fn(async () => USERS),
  isPlatformAdmin: vi.fn(async () => false),
  getMyAccessExceptions: vi.fn(async () => ({})),
  getAppCapabilities: vi.fn(async () => ({ lavagemGranular: false, eotGranular: false, eotResponsaveis: false, viaturasLocal: false })),
}));

import { PermissionsProvider, usePermissions } from '@/contexts/PermissionsContext';

const Probe = () => { const p = usePermissions(); return <span>{p.isAdmin ? 'admin' : 'não admin'}</span>; };

beforeEach(() => { listRoles.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('Erro ao carregar permissões', () => {
  it('mostra o erro (não "Sem acesso") e recupera com "Tentar de novo"', async () => {
    listRoles.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue(ROLES);
    render(<PermissionsProvider><Probe /></PermissionsProvider>);

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar as permissões');
    expect(screen.queryByText(/Sem acesso/)).toBeNull();
    expect(screen.queryByText('admin')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('admin')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(listRoles).toHaveBeenCalledTimes(2);
  });
});
