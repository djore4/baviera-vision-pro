import { useCallback, useEffect, useState } from 'react';
import { carregarLeadsCme, LEADS_CME_CHANGED_EVENT, type LeadsPorEnc } from '@/lib/leads-cme';

/** Leads CME abertas (por ENC), com recarga quando uma lead é gravada/limpa noutro sítio da app.
 *  `null` até carregar ou se a tabela ainda não existir. `enabled` false: não lê nada (sem acesso). */
export function useLeadsCme(enabled = true): LeadsPorEnc | null {
  const [leads, setLeads] = useState<LeadsPorEnc | null>(null);
  const carregar = useCallback(() => { carregarLeadsCme().then(setLeads).catch(() => setLeads(null)); }, []);
  useEffect(() => {
    if (!enabled) { setLeads(null); return; }
    carregar();
    window.addEventListener(LEADS_CME_CHANGED_EVENT, carregar);
    return () => window.removeEventListener(LEADS_CME_CHANGED_EVENT, carregar);
  }, [carregar, enabled]);
  return leads;
}
