import { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { usePermissions } from '@/contexts/PermissionsContext';
import { ESTADO_LEAD, encKey, estadoLead, gravarLeadCme, limparLeadCme, type LeadsPorEnc } from '@/lib/leads-cme';
import { toLocalIsoDay } from '@/lib/utils';
import type { ControlRecord } from '@/types/data';

const fmt = (iso: string) => iso.split('-').reverse().join('/');

/* Célula "Lead CME" das tabelas de processos (WIP VN e Carteira): mostra se a lead já foi aberta e a data.
 * Só os BEV têm Lead CME. Quem tem 'edit' no tab leads-cme marca "aberta hoje" ou limpa a data aqui mesmo
 * (a data exata edita-se no tab Leads CME ou no editor do registo). */
export function LeadCmeCell({ record, leads }: { record: ControlRecord; leads: LeadsPorEnc | null }) {
  const { canEdit } = usePermissions();
  const [busy, setBusy] = useState(false);
  if (record.bev !== 1) return <span className="text-muted-foreground">—</span>;
  const k = encKey(record.enc);
  if (!k) return <span className="text-muted-foreground" title="Sem ENC não é possível associar a lead">sem ENC</span>;
  if (leads === null) return <span className="text-muted-foreground">…</span>;

  const lead = leads.get(k);
  if (!lead && record.status === 'Retail') return <span className="text-muted-foreground" title="Já entregue, sem lead registada">—</span>;
  const gere = canEdit('leads-cme');
  const correr = async (f: () => Promise<void>) => {
    setBusy(true);
    try { await f(); } catch (e) { toast.error((e as Error).message || 'Não foi possível guardar a lead.'); } finally { setBusy(false); }
  };
  const parar = (e: React.MouseEvent) => e.stopPropagation(); // a linha abre o editor

  if (lead) {
    return (
      <span className="inline-flex items-center gap-1" onClick={parar}>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${ESTADO_LEAD.aberta.cls}`} title="Lead CME aberta">✓ {fmt(lead.aberta_em)}</span>
        {gere && (
          <button type="button" disabled={busy} title="Limpar a data da lead" aria-label="Limpar a data da lead"
            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => void correr(() => limparLeadCme(k))}>
            <X className="h-3 w-3" />
          </button>
        )}
      </span>
    );
  }

  const estado = estadoLead(record, undefined, new Date());
  return (
    <span className="inline-flex items-center gap-1" onClick={parar}>
      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${ESTADO_LEAD[estado].cls}`} title="Lead CME ainda por abrir">
        {estado === 'atrasada' || estado === 'abrir' ? ESTADO_LEAD[estado].label : 'Por abrir'}
      </span>
      {gere && (
        <button type="button" disabled={busy} title="Marcar como aberta hoje" aria-label="Marcar a lead como aberta hoje"
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => void correr(() => gravarLeadCme(k, toLocalIsoDay(new Date())))}>
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
        </button>
      )}
    </span>
  );
}
