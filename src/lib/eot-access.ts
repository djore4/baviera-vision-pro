import type { AppCapabilities } from '@/lib/permissions';

/* Visibilidade total no End-of-Term (ver e controlar todos os contratos, e
 * atribuir responsáveis): o administrador e quem tem a permissão 'end-of-term:todos'.
 * Os restantes (vendedores) veem e alteram só os contratos que lhes estão afetos
 * (owner_email) — a base de dados impõe o mesmo (migração eot_isolamento_vendedor).
 *
 * Enquanto a migração não está aplicada (capabilities.eotGranular), mantém-se a
 * regra antiga por NOME de função (Finance), para o deploy do código não tirar
 * visão a ninguém antes de a base de dados ser migrada. Remover o ramo `legacy`
 * (e `EOT_FULL_ACCESS_ROLES`) depois de aplicada a migração em todos os ambientes. */
export const EOT_FULL_ACCESS_ROLES = new Set(['Finance']);

export interface EotDirectorInput {
  isAdmin: boolean;
  roleName: string | null;
  capabilities: AppCapabilities;
  canView: (tab: string) => boolean;
}

export function eotIsDirector(i: EotDirectorInput): boolean {
  if (i.isAdmin) return true;
  if (i.capabilities.eotGranular) return i.canView('end-of-term:todos');
  // legacy: regra por nome de função (ver o comentário acima)
  return !!i.roleName && EOT_FULL_ACCESS_ROLES.has(i.roleName);
}

/* Supervisor EoT: dentro do tab End-of-Term tem as mesmas permissões que o administrador
 * (filtro por vendedor do mapa, criar utilizadores responsáveis). Fora deste tab não muda nada.
 * A edge function admin-users impõe o mesmo nome de perfil para a criação de utilizadores. */
export const EOT_SUPERVISOR_ROLE = 'Supervisor EoT';

export function eotHasAdminRights(i: Pick<EotDirectorInput, 'isAdmin' | 'roleName'>): boolean {
  return i.isAdmin || i.roleName === EOT_SUPERVISOR_ROLE;
}

/* Chefe de equipa: perfil com a permissão 'end-of-term:local'. Vê os contratos da sua
 * equipa (os responsáveis que o têm como chefe, em eot_owners) e gere essa equipa.
 * Só existe depois da migração dos responsáveis (capabilities.eotResponsaveis).
 * Quem já é diretor não é "chefe local": tem a visão total. */
export function eotIsLocalLead(i: EotDirectorInput): boolean {
  if (eotIsDirector(i)) return false;
  return i.capabilities.eotResponsaveis && i.canView('end-of-term:local');
}

/* Separador "Users" (responsáveis e nomes do Excel): o perfil Supervisor EoT, apesar de
 * ver todos os contratos, não tem acesso a este separador (só admin, Finance e chefes de
 * equipa). Decisão definitiva — não depende de permissões configuráveis. */
export const EOT_NO_USERS_TAB_ROLES = new Set(['Supervisor EoT']);

export function eotCanSeeUsersTab(i: { isAdmin: boolean; roleName: string | null; canManage: boolean }): boolean {
  if (!i.canManage) return false;
  if (i.isAdmin) return true;
  return !(i.roleName && EOT_NO_USERS_TAB_ROLES.has(i.roleName));
}

/* Contas sem qualquer acesso ao End-of-Term (nem ao tab nem às permissões `end-of-term:*`),
 * seja qual for o perfil. A base de dados impõe o mesmo (migração
 * eot_conta_salesforce_sem_acesso). */
export const EOT_BLOCKED_EMAILS = new Set(['caetanosalesforce@caetano.pt']);

export function eotAccountBlocked(email: string | null | undefined): boolean {
  return !!email && EOT_BLOCKED_EMAILS.has(email.toLowerCase());
}
