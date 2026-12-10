import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AppRole, AppUser } from '@/lib/permissions';

/* Falha a ler as permissões: não pode aparecer como "Sem acesso", e "Tentar de novo" recupera. */

const ROLES: AppRole[] = [{ name: 'Admin', is_admin: true }];
const USERS: AppUser[] = [{ id: 1, nome: 'A', email: 'a@x.pt', perfil: 'Admin', local: null, negocio: null, marca: null }];

const listRoles = vi.fn(async () => ROLES);
const isPlatformAdmin = vi.fn(async () => false);
let USERS_NOW: AppUser[] = USERS;
let SESSION_EMAIL = 'a@x.pt';
vi.mock('@/App', () => ({ useAuth: () => ({ session: { user: { email: SESSION_EMAIL } } }) }));
vi.mock('@/lib/permissions', async orig => ({
  ...(await orig<typeof import('@/lib/permissions')>()),
  listRoles: () => listRoles(),
  listUsers: vi.fn(async () => USERS_NOW),
  isPlatformAdmin: () => isPlatformAdmin(),
  getMyAccessExceptions: vi.fn(async () => ({})),
  getAppCapabilities: vi.fn(async () => ({ lavagemGranular: false, eotGranular: false, eotResponsaveis: false, viaturasLocal: false })),
}));

import { PermissionsProvider, RequireTab, usePermissions } from '@/contexts/PermissionsContext';

const Probe = () => { const p = usePermissions(); return <span>{p.isAdmin ? 'admin' : 'não admin'}</span>; };

beforeEach(() => {
  listRoles.mockReset(); isPlatformAdmin.mockReset().mockResolvedValue(false);
  USERS_NOW = USERS; SESSION_EMAIL = 'a@x.pt';
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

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

  it('lista de perfis vazia (sessão não reconhecida) conta como falha, não como "Sem acesso"', async () => {
    listRoles.mockResolvedValue([]);
    render(<PermissionsProvider><Probe /></PermissionsProvider>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar as permissões');
    expect(screen.queryByText(/Sem acesso/)).toBeNull();
  });

  it('lista de perfis vazia para um administrador da plataforma não é erro', async () => {
    listRoles.mockResolvedValue([]);
    isPlatformAdmin.mockResolvedValue(true);
    render(<PermissionsProvider><Probe /></PermissionsProvider>);
    expect(await screen.findByText('admin')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Ecrã "Sem acesso"', () => {
  it('mostra o email da sessão e permite terminar sessão', async () => {
    listRoles.mockResolvedValue([{ name: 'Nada', is_admin: false, permissions_matriz: {} }]);
    SESSION_EMAIL = 'outra.conta@x.pt';
    USERS_NOW = [{ id: 2, nome: 'B', email: 'outra.conta@x.pt', perfil: 'Nada', local: null, negocio: null, marca: null }];
    render(
      <MemoryRouter>
        <PermissionsProvider><RequireTab tab="retails"><span>conteúdo</span></RequireTab></PermissionsProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Sem acesso' })).toBeTruthy();
    expect(screen.getByText('outra.conta@x.pt')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Terminar sessão' })).toBeTruthy();
  });
});
