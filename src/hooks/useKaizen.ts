import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/App';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useLeadsCme } from '@/hooks/useLeadsCme';
import { meuResp, nomeCurto } from '@/lib/painel';
import { ESCALA_CHANGED_EVENT, lerEscalaDoDia } from '@/components/EscalaBoard';
import { VN_CONFIG } from '@/lib/escala-vn';
import {
  MULTAS_CHANGED_EVENT, respsComBev, resumoEscalaDia, resumoLeadsKaizen, resumoMultasCiclo,
  type MultaLancada, type ResumoEscalaDia, type ResumoMultas,
} from '@/lib/kaizen';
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

/** Multas do ciclo em curso. null sem acesso, a carregar ou com erro. */
export function useResumoMultas(): ResumoMultas | null {
  const { canView } = usePermissions();
  const pode = canView('multas');
  const [res, setRes] = useState<ResumoMultas | null>(null);
  const carregar = useCallback(async () => {
    const [pen, cyc] = await Promise.all([
      supabase.from('penalties').select('resp, value, cycle_id'),
      supabase.from('penalty_cycles').select('id').order('id', { ascending: false }).limit(1),
    ]);
    if (pen.error || cyc.error) { setRes(null); return; }
    const ciclo = (cyc.data?.[0] as { id: number } | undefined)?.id ?? 1;
    setRes(resumoMultasCiclo((pen.data ?? []) as MultaLancada[], ciclo));
  }, []);
  useEffect(() => {
    if (!pode) { setRes(null); return; }
    void carregar();
    const f = () => { void carregar(); };
    window.addEventListener(MULTAS_CHANGED_EVENT, f);
    return () => window.removeEventListener(MULTAS_CHANGED_EVENT, f);
  }, [pode, carregar]);
  return res;
}

/** Escala VN de hoje. null sem acesso, a carregar ou sem escala gravada. */
export function useEscalaHoje(): ResumoEscalaDia | null {
  const { canView } = usePermissions();
  const pode = canView('escala');
  const [res, setRes] = useState<ResumoEscalaDia | null>(null);
  const carregar = useCallback(async () => {
    const dia = await lerEscalaDoDia(VN_CONFIG, new Date()).catch(() => null);
    setRes(dia ? resumoEscalaDia(dia) : null);
  }, []);
  useEffect(() => {
    if (!pode) { setRes(null); return; }
    void carregar();
    const f = () => { void carregar(); };
    window.addEventListener(ESCALA_CHANGED_EVENT, f);
    return () => window.removeEventListener(ESCALA_CHANGED_EVENT, f);
  }, [pode, carregar]);
  return res;
}
