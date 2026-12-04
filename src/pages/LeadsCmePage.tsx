import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/App';
import { meuResp, nomeCurto } from '@/lib/painel';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import {
  carregarLeadsCme, diasAntesDaEntrega, encKey, estadoLead, gravarLeadCme, isBevEmCarteira, abrirDesde,
  LEAD_ANTECEDENCIA_MESES, limparLeadCme, resumoLeads, URGENCIA, type EstadoLead, type LeadsPorEnc,
} from '@/lib/leads-cme';
import { chip } from '@/lib/chip';
import { toLocalIsoDay, cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

/* ── Tab Leads CME (Vendas VN) ────────────────────────────────────────────────
 * Lead CME: oportunidade que o concessionário abre na plataforma da BMW para ser adjudicada a oferta
 * de instalação da wallbox BMW. Lista os BEV em carteira, a entrega prevista (MÊS1) e a data em que a
 * lead foi aberta. O objetivo é abrir cerca de 2 meses antes da entrega prevista.
 * 'view': consulta; 'edit': regista/limpa a data de abertura (tabela leads_cme, por ENC).
 * ──────────────────────────────────────────────────────────────────────────── */

const ESTADOS: Record<EstadoLead, { label: string; cls: string }> = {
  atrasada: { label: 'Atrasada', cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  abrir: { label: 'Abrir agora', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  'sem-previsao': { label: 'Sem previsão', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300' },
  aguarda: { label: 'Ainda cedo', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' },
  aberta: { label: 'Aberta', cls: 'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300' },
};

type Filtro = EstadoLead | 'todas' | 'por-abrir';
const FILTROS: { key: Filtro; label: string }[] = [
  { key: 'por-abrir', label: 'Por abrir' },
  { key: 'atrasada', label: 'Atrasadas' },
  { key: 'abrir', label: 'Abrir agora' },
  { key: 'aguarda', label: 'Ainda cedo' },
  { key: 'sem-previsao', label: 'Sem previsão' },
  { key: 'aberta', label: 'Abertas' },
  { key: 'todas', label: 'Todas' },
];

const fmtIso = (iso: string) => iso.split('-').reverse().join('/');
const fmtMes = (mes1: string) => { const m = mes1.trim().match(/^(\d{4})\/(\d{1,2})$/); return m ? `${m[2].padStart(2, '0')}/${m[1]}` : '—'; };
const fmtDia = (d: Date | null) => (d ? `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '—');

export default function LeadsCmePage() {
  const { data } = useData();
  const { session } = useAuth();
  const { canEdit, me, effectiveEmail } = usePermissions();
  const gere = canEdit('leads-cme');
  const [leads, setLeads] = useState<LeadsPorEnc | null>(null);
  const [semTabela, setSemTabela] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('por-abrir');
  const [q, setQ] = useState('');
  // Filtro por responsável (RESP). undefined = por omissão (o próprio, se for comercial); null = todos.
  const [respSel, setRespSel] = useState<string | null | undefined>(undefined);
  const hoje = useMemo(() => new Date(), []);
  const hojeIso = toLocalIsoDay(hoje);

  const carregar = useCallback(async () => {
    const l = await carregarLeadsCme().catch(() => null);
    setSemTabela(l === null);
    setLeads(l ?? new Map());
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const linhas = useMemo(() => (data?.control ?? []).filter(isBevEmCarteira).map(r => {
    const lead = leads?.get(encKey(r.enc));
    return { r, lead, estado: estadoLead(r, lead, hoje), desde: abrirDesde(r.mes1) };
  }).sort((a, b) =>
    URGENCIA[a.estado] - URGENCIA[b.estado] || a.r.mes1.localeCompare(b.r.mes1) || a.r.resp.localeCompare(b.r.resp, 'pt')),
  [data, leads, hoje]);

  const email = effectiveEmail ?? session?.user.email ?? null;
  const eu = useMemo(() => meuResp(nomeCurto(me?.nome, email) || email, linhas.map(l => l.r.resp)), [me, email, linhas]);
  const resps = useMemo(() => Array.from(new Set(linhas.map(l => l.r.resp.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt')), [linhas]);
  // Por omissão, quem é comercial vê as suas; os restantes (chefia) veem todas.
  const resp = respSel === undefined ? eu : respSel;
  const doEscopo = useMemo(() => (resp ? linhas.filter(l => l.r.resp.trim() === resp) : linhas), [resp, linhas]);

  const resumo = useMemo(() => resumoLeads(doEscopo.map(l => l.estado)), [doEscopo]);

  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase();
    return doEscopo
      .filter(l => filtro === 'todas' ? true : filtro === 'por-abrir' ? l.estado === 'atrasada' || l.estado === 'abrir' : l.estado === filtro)
      .filter(l => !t || `${l.r.cliente} ${l.r.enc} ${l.r.chas} ${l.r.model} ${l.r.version} ${l.r.resp}`.toLowerCase().includes(t));
  }, [doEscopo, filtro, q]);

  const guardar = async (enc: string, abertaEm: string | null) => {
    setBusy(enc);
    try {
      if (abertaEm) await gravarLeadCme(enc, abertaEm); else await limparLeadCme(enc);
      await carregar();
    } catch (e) { toast.error((e as Error).message || 'Não foi possível guardar a data da lead.'); }
    finally { setBusy(null); }
  };

  if (!data || !leads) return <div className="grid h-96 place-items-center text-sm text-muted-foreground">A carregar as leads…</div>;

  const tile = (label: string, n: number, cls: string, f: Filtro) => (
    <button key={label} onClick={() => setFiltro(f)}
      className={cn('rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary', filtro === f && 'border-primary')}>
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-2xl font-black tabular-nums', cls)}>{n}</p>
    </button>
  );

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div>
        <h1 className="text-lg font-black">Leads CME</h1>
        <p className="text-xs text-muted-foreground">
          BEV em carteira e data de abertura da lead CME (wallbox BMW). Abrir a lead cerca de {LEAD_ANTECEDENCIA_MESES} meses antes da entrega prevista (MÊS).
        </p>
      </div>

      {semTabela && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          A tabela das leads ainda não existe na base de dados (migração por aplicar): as datas não podem ser lidas nem gravadas.
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tile('Atrasadas', resumo.atrasada, 'text-red-600', 'atrasada')}
        {tile('Abrir agora', resumo.abrir, 'text-amber-600', 'abrir')}
        {tile('Abertas', resumo.abertas, 'text-green-600', 'aberta')}
        {tile('BEV em carteira', resumo.total, '', 'todas')}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-2 flex flex-wrap items-center gap-1" role="group" aria-label="Responsável">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Responsável</span>
          <button className={chip(!resp)} onClick={() => setRespSel(null)}>Todos</button>
          {resps.map(r => (
            <button key={r} className={chip(resp === r)} onClick={() => setRespSel(r)}>{r}{r === eu ? ' (eu)' : ''}</button>
          ))}
        </div>
        {FILTROS.map(f => <button key={f.key} className={chip(filtro === f.key)} onClick={() => setFiltro(f.key)}>{f.label}</button>)}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Cliente, ENC, chassis, modelo…" className="h-9 pl-8 text-xs" />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[820px] text-xs">
          <thead>
            <tr className="border-b text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              <th className="p-2.5">Resp.</th><th className="p-2.5">Cliente</th><th className="p-2.5">Viatura</th>
              <th className="p-2.5">ENC</th><th className="p-2.5">Entrega prevista</th><th className="p-2.5">Abrir desde</th>
              <th className="p-2.5">Lead aberta em</th><th className="p-2.5">Estado</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map(({ r, lead, estado, desde }) => {
              const k = encKey(r.enc);
              const dias = lead ? diasAntesDaEntrega(lead.aberta_em, r.mes1) : null;
              return (
                <tr key={r.id ?? `${k}-${r.chas}`} className="border-b last:border-0">
                  <td className="p-2.5 font-bold">{r.resp || '—'}</td>
                  <td className="p-2.5">{r.cliente || '—'}</td>
                  <td className="p-2.5">{[r.model, r.version].filter(Boolean).join(' ') || '—'}
                    {r.chas.trim() && <span className="ml-1 text-muted-foreground">…{r.chas.trim().slice(-7)}</span>}</td>
                  <td className="p-2.5 tabular-nums">{k || '—'}</td>
                  <td className="p-2.5 tabular-nums">{fmtMes(r.mes1)}</td>
                  <td className="p-2.5 tabular-nums">{fmtDia(desde)}</td>
                  <td className="p-2.5">
                    {!k ? <span className="text-muted-foreground">sem ENC</span> : gere ? (
                      <span className="inline-flex items-center gap-1">
                        <Input type="date" max={hojeIso} value={lead?.aberta_em ?? ''} disabled={busy === k || semTabela}
                          onChange={e => e.target.value && void guardar(k, e.target.value)}
                          className="h-8 w-36 text-xs" aria-label={`Data de abertura da lead ${k}`} />
                        {!lead && (
                          <button type="button" className={chip(false)} disabled={busy === k || semTabela} onClick={() => void guardar(k, hojeIso)}
                            title="Marcar como aberta hoje">
                            {busy === k ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                          </button>
                        )}
                        {lead && (
                          <button type="button" className={chip(false)} disabled={busy === k} onClick={() => void guardar(k, null)} title="Limpar a data">
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ) : (
                      <span className="tabular-nums">{lead ? fmtIso(lead.aberta_em) : '—'}</span>
                    )}
                    {dias !== null && <span className="ml-1 text-[10px] text-muted-foreground">{dias >= 0 ? `${dias} dias antes da entrega` : 'após a entrega prevista'}</span>}
                  </td>
                  <td className="p-2.5"><span className={cn('rounded-md px-2 py-0.5 text-[10px] font-bold', ESTADOS[estado].cls)}>{ESTADOS[estado].label}</span></td>
                </tr>
              );
            })}
            {visiveis.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Sem viaturas neste filtro.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
