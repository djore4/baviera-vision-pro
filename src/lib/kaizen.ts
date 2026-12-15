import type { ControlRecord } from '@/types/data';
import { encKey, estadoLead, isBevEmCarteira, resumoLeads, type LeadsPorEnc, type ResumoLeads } from '@/lib/leads-cme';

/* ── Kaizen: cálculo do resumo do topo (sem UI, para testar à parte) ───────────
 * O Kaizen junta Leads CME, Multas e Escala. No topo mostra um indicador de cada
 * (só dos que a pessoa vê) e na barra lateral o número de leads CME atrasadas.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Evento emitido pelo tab Multas depois de uma alteração (o resumo recarrega-se). */
export const MULTAS_CHANGED_EVENT = 'multas-changed';

/** Resumo das leads CME no escopo de quem vê: o comercial vê as suas (se `resp` for
 *  conhecido); quem não é comercial (resp null) vê todas. Igual ao tab Leads CME. */
export function resumoLeadsKaizen(
  control: ControlRecord[], leads: LeadsPorEnc, hoje: Date, resp: string | null,
): ResumoLeads {
  const estados = control
    .filter(isBevEmCarteira)
    .filter(r => !resp || r.resp.trim() === resp)
    .map(r => estadoLead(r, leads.get(encKey(r.enc)), hoje));
  return resumoLeads(estados);
}

/** Responsáveis com BEV em carteira (para identificar o próprio comercial). */
export const respsComBev = (control: ControlRecord[]) =>
  Array.from(new Set(control.filter(isBevEmCarteira).map(r => r.resp.trim()).filter(Boolean)));

export interface MultaLancada { resp: string; value: number; cycle_id: number }
export interface ResumoMultas { total: number; n: number; topo: { resp: string; total: number } | null }

/** Total e número de multas do ciclo em curso, e quem lidera. */
export function resumoMultasCiclo(penalties: MultaLancada[], ciclo: number): ResumoMultas {
  const doCiclo = penalties.filter(p => p.cycle_id === ciclo);
  const porResp = new Map<string, number>();
  for (const p of doCiclo) porResp.set(p.resp, (porResp.get(p.resp) ?? 0) + Number(p.value || 0));
  let topo: ResumoMultas['topo'] = null;
  for (const [resp, total] of porResp) if (!topo || total > topo.total) topo = { resp, total };
  return { total: doCiclo.reduce((s, p) => s + Number(p.value || 0), 0), n: doCiclo.length, topo };
}

/** Tipologias que significam "não está ao serviço" nesse dia. */
export const AUSENCIAS = ['FOLGAS', 'FÉRIAS', 'FORMAÇÃO'] as const;
export interface ResumoEscalaDia {
  ausentes: { ini: string; motivo: string }[];
  stand: string[];
  genius: string[];
}

/** Escala de um dia (iniciais por tipologia) → quem está ausente e quem está no stand/Genius. */
export function resumoEscalaDia(dia: Partial<Record<string, string[]>>): ResumoEscalaDia {
  const ausentes = AUSENCIAS.flatMap(motivo => (dia[motivo] ?? []).map(ini => ({ ini, motivo })));
  return { ausentes, stand: dia.STAND ?? [], genius: dia.Genius ?? [] };
}
