import { useMemo } from 'react';
import { nomeCurto } from '@/lib/nome';
import { useAuth } from '@/App';
import { usePermissions } from '@/contexts/PermissionsContext';
import { eotIsDirector, eotIsLocalLead, eotCanSeeUsersTab, eotHasAdminRights } from '@/lib/eot-access';
import type { Scope } from '@/lib/eot';

/* Escopo de acesso ao End-of-Term:
 *  - administrador e quem tem a permissão 'end-of-term:todos' (ex.: Finance) → veem tudo;
 *  - chefe de equipa ('end-of-term:local') → os contratos da sua equipa, que a base de
 *    dados já devolve (RLS); por isso não se filtra por owner_email no cliente;
 *  - vendedores → apenas os contratos de que são responsáveis (owner_email).
 * Ver eotIsDirector (regra, com a compatibilidade com a base ainda não migrada). */
export function useEotScope() {
  const { session } = useAuth();
  const { isAdmin, roleName, me, canView, capabilities, effectiveEmail } = usePermissions();

  // Em "ver como", o escopo é o do utilizador simulado (a interface filtra pelo email dele).
  const email = effectiveEmail ?? session?.user.email ?? null;
  const nome = nomeCurto(me?.nome, email) || email;

  const isDirector = eotIsDirector({ isAdmin, roleName, capabilities, canView });

  const isLocalLead = eotIsLocalLead({ isAdmin, roleName, capabilities, canView });

  const scope = useMemo<Scope>(() => ({ isDirector, isLocalLead, email }), [isDirector, isLocalLead, email]);

  // Quem pode atribuir contratos e gerir responsáveis (e o mapa de nomes do Excel).
  const canManage = isDirector || isLocalLead;

  // Administrador, ou Supervisor EoT (só neste tab): filtro por vendedor.
  const hasAdminRights = eotHasAdminRights({ isAdmin, roleName });

  // Separador Users: exclui o perfil Supervisor EoT (ver eotCanSeeUsersTab).
  const canSeeUsersTab = eotCanSeeUsersTab({ isAdmin, roleName, canManage });

  return { scope, isDirector, isLocalLead, canManage, canSeeUsersTab, isAdmin, hasAdminRights, myEmail: email, myNome: nome };
}
