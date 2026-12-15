import { useMemo } from 'react';
import { useAuth } from '@/App';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useLeadsCme } from '@/hooks/useLeadsCme';
import { meuResp, nomeCurto } from '@/lib/painel';
import { respsComBev, resumoLeadsKaizen } from '@/lib/kaizen';
import type { ResumoLeads } from '@/lib/leads-cme';

/** Resumo das leads CME de quem vê (o comercial: as suas; a chefia: todas).
 *  null sem acesso ao tab, enquanto carrega ou sem a tabela. */
export function useResumoLeadsCme(): ResumoLeads | null {
  const { canView, me, effectiveEmail } = usePermissions();
  const { session } = useAuth();
  const { data } = useData();
  const pode = canView('leads-cme');
  const leads = useLeadsCme(pode);
  const email = effectiveEmail ?? session?.user.email ?? null;
  return useMemo(() => {
    if (!pode || !leads || !data) return null;
    const resp = meuResp(nomeCurto(me?.nome, email) || email, respsComBev(data.control));
    return resumoLeadsKaizen(data.control, leads, new Date(), resp);
  }, [pode, leads, data, me, email]);
}
