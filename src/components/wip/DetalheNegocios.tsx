import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Search, Download } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import PedirMatriculaButton from '@/components/PedirMatriculaButton';
import { LeadCmeCell } from '@/components/LeadCmeCell';
import { useLeadsCme } from '@/hooks/useLeadsCme';
import { formatDate, getCurrentWeek } from '@/lib/viaturas';
import { seasonalFlags } from '@/lib/seasonal';
import type { ControlRecord } from '@/types/data';
import { STATUS_COLORS, STATUS_LABELS } from '@/lib/estados-vn';

/* ── Tabela "Detalhe" dos negócios VN ──────────────────────────────────────────
 * A tabela da WIP VN, partilhada com o Negócio VN para que as duas tenham sempre
 * as mesmas colunas, ordenação, pesquisa e exportação CSV. Guarda o seu próprio
 * estado (ordenação e pesquisa); recebe as linhas já filtradas pela página.
 * ──────────────────────────────────────────────────────────────────────────── */


export type SortKey = 'resp' | 'gar' | 'status' | 'type' | 'model' | 'version' | 'week198' | 'cliente' | 'fin' | 'date298' | 'biz' | 'enc' | 'chas' | 'mat' | 'neg' | 'dmat' | 'dfat';
type SortDir = 'asc' | 'desc';

const COLUMNS: [SortKey, string][] = [
  ['resp', 'Resp'], ['status', 'Status'], ['type', 'Tipo'],
  ['model', 'Modelo'], ['version', 'Versão'], ['week198', '198'], ['cliente', 'Cliente'],
  ['fin', 'Pag'], ['biz', 'Bizagi'], ['enc', 'Encomenda'], ['chas', 'Chassis'], ['mat', 'Matrícula'],
  ['neg', 'Data Fecho'], ['dmat', 'Data Matrícula'], ['date298', 'Data Retail'], ['dfat', 'Data Fatura'],
];

const time = (d: Date | null | undefined) => d?.getTime() || 0;

function compare(a: ControlRecord, b: ControlRecord, key: SortKey): number {
  switch (key) {
    case 'neg': return time(a.neg) - time(b.neg);
    case 'dmat': return time(a.dmat) - time(b.dmat);
    case 'date298': return time(a.date298) - time(b.date298);
    case 'dfat': return time(a.dfat) - time(b.dfat);
    default: return String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
  }
}

const matches = (r: ControlRecord, term: string) =>
  [r.resp, r.status, r.type, r.model, r.cliente, r.fin, r.gar, r.biz, r.enc, r.chas, r.mat]
    .some(v => (v || '').toLowerCase().includes(term));

export function DetalheNegocios({ rows, openEditor, toolbar, titulo = 'Detalhe', csvNome = 'detalhe_retails', badge, defaultSort = 'date298', maxH = 'max-h-[60vh]' }: {
  rows: ControlRecord[];
  /** Sem editor (sem permissão), as linhas não são clicáveis. */
  openEditor?: (id: string) => void;
  /** Botões extra na barra (ex.: Importar, na WIP). */
  toolbar?: ReactNode;
  titulo?: ReactNode;
  csvNome?: string;
  /** Marca opcional junto ao estado (ex.: "herdado" no Negócio VN). */
  badge?: (r: ControlRecord) => ReactNode;
  defaultSort?: SortKey;
  maxH?: string;
}) {
  const leadsCme = useLeadsCme();
  const [sortKey, setSortKey] = useState<SortKey>(defaultSort);
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [searchTerm, setSearchTerm] = useState('');

  const tableData = useMemo(() => {
    const term = searchTerm.toLowerCase();
    const out = term ? rows.filter(r => matches(r, term)) : [...rows];
    out.sort((a, b) => (sortDir === 'asc' ? 1 : -1) * compare(a, b, sortKey));
    return out;
  }, [rows, sortKey, sortDir, searchTerm]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="h-3 w-3 ml-0.5 opacity-40" />;
    return sortDir === 'asc' ? <ArrowUp className="h-3 w-3 ml-0.5 text-primary" /> : <ArrowDown className="h-3 w-3 ml-0.5 text-primary" />;
  };

  const exportCSV = useCallback(() => {
    const headers = ['RESP', 'GAR', 'STATUS', 'TIPO', 'MODELO', 'VERSÃO', '198', 'CLIENTE', 'FIN', 'Bizagi', 'Encomenda', 'Chassis', 'Matrícula', 'Data Negócio', 'Data Matrícula', 'Data Retail', 'Data Fatura'];
    const data = tableData.map(r => [r.resp, r.gar === 'GAR' ? 'Certo' : 'Incerto', r.status, r.type, r.model, r.version, r.week198, r.cliente, r.fin, r.biz, r.enc, r.chas, r.mat, formatDate(r.neg), formatDate(r.dmat), formatDate(r.date298), formatDate(r.dfat)]);
    const csv = [headers, ...data].map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `${csvNome}_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }, [tableData, csvNome]);

  return (
    <div className="bg-card border border-border rounded-lg">
      <div className="px-2 py-1.5 border-b border-border flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">{titulo} ({tableData.length})</h3>
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary sm:text-[11px]">
            Semana {getCurrentWeek()}{seasonalFlags().fridayPM && <span className="hidden sm:inline"> · Bom fim de semana 🎉</span>}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-48">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input placeholder="Pesquisar..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="h-7 pl-7 text-[11px]" />
          </div>
          {toolbar}
          <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={exportCSV}>
            <Download className="h-3 w-3" />CSV
          </Button>
        </div>
      </div>
      <div className={`overflow-auto ${maxH} relative`}>
        <table className="w-full caption-bottom text-sm">
          <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_hsl(var(--border))]">
            <tr className="text-[10px]">
              {COLUMNS.map(([key, label]) => (
                <th key={key} className="h-9 px-3 text-left align-middle font-medium text-muted-foreground cursor-pointer select-none hover:text-foreground whitespace-nowrap bg-card" onClick={() => toggleSort(key)}>
                  <span className="inline-flex items-center">{label}<SortIcon col={key} /></span>
                </th>
              ))}
              <th className="h-9 px-3 text-left align-middle font-medium text-muted-foreground whitespace-nowrap bg-card" title="Lead CME (wallbox BMW): só BEV">Lead CME</th>
            </tr>
          </thead>
          <tbody>
            {tableData.length === 0 && (
              <tr><td colSpan={COLUMNS.length + 1} className="py-8 text-center text-xs text-muted-foreground">Sem negócios para os filtros escolhidos.</td></tr>
            )}
            {tableData.map((r, i) => (
              <tr key={r.id ?? i} onClick={() => r.id && openEditor?.(r.id)} title={openEditor ? 'Clicar para editar' : undefined} className={`text-[11px] border-b border-border transition-colors hover:bg-muted/50${openEditor ? ' cursor-pointer' : ''}`}>
                <td className="px-3 py-1 font-medium whitespace-nowrap">{r.resp}</td>
                <td className="px-3 py-1 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: STATUS_COLORS[r.status] || '#888' }} />
                    {STATUS_LABELS[r.status] ?? r.status}
                  </span>
                  {badge?.(r)}
                </td>
                <td className="px-3 py-1">{r.type}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.model}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.version}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.week198}</td>
                <td className="px-3 py-1 max-w-[120px] truncate" title={r.cliente}>{r.cliente}</td>
                <td className="px-3 py-1">{r.fin}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.biz}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.enc}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.chas}</td>
                <td className="px-3 py-1 whitespace-nowrap">
                  {r.status === 'Carteira'
                    ? (r.matPedidaEm
                      ? <span className="inline-flex items-center rounded border border-green-500/40 bg-green-500/10 px-2 py-1 text-[10px] font-medium text-green-600"
                          title={`Resposta "matrícula pedida" recebida a ${formatDate(r.matPedidaEm)}`}>
                          Matrícula pedida · {formatDate(r.matPedidaEm)}
                        </span>
                      : <PedirMatriculaButton record={{ cliente: r.cliente, enc: r.enc, chas: r.chas, biz: r.biz, fin: r.fin, ret: r.ret }} />)
                    : r.mat}
                </td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.neg)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.dmat)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.date298)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.dfat)}</td>
                <td className="px-3 py-1 whitespace-nowrap"><LeadCmeCell record={r} leads={leadsCme} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
