import { useMemo, useState, useCallback } from 'react';
import { ArrowRight, Clock, Plus } from 'lucide-react';
import { RowDeleteButton } from '@/components/RowDeleteButton';

/* Funil de vendas (Frio → Morno → Quente) partilhado entre VN e VU. Cada página
 * fornece os seus negócios já normalizados; o board trata do filtro por
 * responsável, das três tabelas e do funil visual. */

const STATUS_CONFIG = {
  Frio: { color: '#1C69D4', bg: 'bg-blue-700', light: 'bg-blue-50', border: 'border-blue-700', text: 'text-blue-700', header: 'bg-blue-700' },
  Morno: { color: '#D4A017', bg: 'bg-yellow-600', light: 'bg-yellow-50', border: 'border-yellow-600', text: 'text-yellow-700', header: 'bg-yellow-600' },
  Quente: { color: '#DC2626', bg: 'bg-red-600', light: 'bg-red-50', border: 'border-red-600', text: 'text-red-700', header: 'bg-red-600' },
} as const;

export type FunilStatus = keyof typeof STATUS_CONFIG;
export const FUNIL_STATUSES = Object.keys(STATUS_CONFIG) as FunilStatus[];

export interface FunilRow {
  /** Id do registo em control_records (só o funil VN o preenche). */
  id?: string;
  status: FunilStatus;
  resp: string;
  version: string;
  cliente: string;
  obs: string;
}

export function FunilBoard({ records, onEdit, onNew, onDelete, canWriteRow, onPassar, pendentes }: {
  records: FunilRow[];
  /** Quando existe, só as linhas para as quais devolve true se editam/eliminam (vendedor: as suas). */
  canWriteRow?: (r: FunilRow) => boolean;
  onEdit?: (id: string) => void;
  /** Recebe o responsável filtrado (se houver) para pré-preencher o negócio novo. */
  onNew?: (resp: string | null) => void;
  onDelete?: (id: string) => Promise<unknown> | void;
  /** Pedir para passar a negócio (Carteira), nas linhas que se podem escrever. */
  onPassar?: (id: string) => void;
  /** Ids com um pedido à espera do administrador. */
  pendentes?: ReadonlySet<string>;
}) {
  const comAcoes = !!onDelete || !!onPassar;
  const [selectedResp, setSelectedResp] = useState<string | null>(null);

  const responsaveis = useMemo(() => {
    const set = new Set(records.map(r => r.resp));
    return Array.from(set).sort();
  }, [records]);

  const filtered = useMemo(() =>
    selectedResp ? records.filter(r => r.resp === selectedResp) : records,
    [records, selectedResp]
  );

  const byStatus = useMemo(() => {
    const map: Record<string, typeof records> = { Frio: [], Morno: [], Quente: [] };
    filtered.forEach(r => {
      if (map[r.status]) map[r.status].push(r);
    });
    return map;
  }, [filtered]);

  const total = filtered.length || 1;
  const counts = {
    Frio: byStatus.Frio.length,
    Morno: byStatus.Morno.length,
    Quente: byStatus.Quente.length,
  };

  const handleResp = useCallback((resp: string) => {
    setSelectedResp(prev => prev === resp ? null : resp);
  }, []);

  return (
    <div className="flex flex-col gap-4 animate-fade-in">

      {/* Cabeçalho da página: título e total à esquerda, "Novo negócio" à direita (largura toda em mobile) */}
      {onNew && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Funil de vendas</h2>
            <p className="text-[11px] text-muted-foreground">
              {filtered.length} {filtered.length === 1 ? 'negócio' : 'negócios'}{selectedResp ? ` · ${selectedResp}` : ''}
            </p>
          </div>
          <button type="button" onClick={() => onNew(selectedResp)}
            className="flex w-full sm:w-auto items-center justify-center gap-1.5 px-4 py-2.5 sm:py-1.5 text-sm sm:text-xs bg-amber-500 text-black font-semibold rounded-md hover:bg-amber-400 transition-colors">
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />Novo negócio
          </button>
        </div>
      )}

      {/* Filtro RESP */}
      <div className="order-1 bg-card border border-border rounded-lg p-3">
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">Responsável</p>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSelectedResp(null)}
            className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
              !selectedResp ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:bg-accent'
            }`}
          >
            Todos
          </button>
          {responsaveis.map(r => (
            <button
              key={r}
              onClick={() => handleResp(r)}
              className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
                selectedResp === r ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:bg-accent'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Tabelas — em mobile empilham por ordem Quente > Morno > Frio; em desktop mantêm Frio > Morno > Quente */}
      <div className="order-3 xl:order-2 grid grid-cols-1 xl:grid-cols-3 gap-4">
        {(['Frio', 'Morno', 'Quente'] as FunilStatus[]).map(status => {
          const cfg = STATUS_CONFIG[status];
          const rows = byStatus[status];
          const orderClass = status === 'Frio' ? 'order-3 xl:order-1' : status === 'Quente' ? 'order-1 xl:order-3' : 'order-2';
          return (
            <div key={status} className={`${orderClass} bg-card border ${cfg.border} rounded-lg overflow-hidden`}>
              <div className={`${cfg.header} px-3 py-2 flex items-center justify-between`}>
                <span className="text-white font-bold text-sm uppercase tracking-wide">{status}</span>
                <span className="text-white/80 text-xs font-semibold">{rows.length} negócios</span>
              </div>
              <div className="overflow-auto max-h-[45vh]">
                <table className="w-full text-[11px]">
                  <thead className="sticky top-0 bg-card border-b border-border">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-semibold text-muted-foreground w-10">RESP</th>
                      <th className="px-2 py-1.5 text-left font-semibold text-muted-foreground">VERSÃO</th>
                      <th className="px-2 py-1.5 text-left font-semibold text-muted-foreground">CLIENTE</th>
                      <th className="px-2 py-1.5 text-left font-semibold text-muted-foreground">OBS</th>
                      {comAcoes && <th className="sticky right-0 w-8 bg-card" aria-label="Ações" />}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={comAcoes ? 5 : 4} className="px-2 py-6 text-center text-muted-foreground">
                          Sem registos
                        </td>
                      </tr>
                    ) : (
                      rows.map((r, i) => {
                        const escreve = !!r.id && (!canWriteRow || canWriteRow(r));
                        return (
                        <tr
                          key={r.id ?? i}
                          onClick={() => escreve && onEdit?.(r.id!)}
                          title={onEdit && escreve ? 'Clicar para editar' : undefined}
                          className={`border-b border-border/50 hover:bg-muted/30 transition-colors${onEdit && escreve ? ' cursor-pointer' : ''}`}
                        >
                          <td className="px-2 py-1.5 font-semibold">{r.resp}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap">{r.version}</td>
                          <td className="px-2 py-1.5 max-w-[120px]">
                            <span className="block truncate">{r.cliente}</span>
                            {!!r.id && pendentes?.has(r.id) && (
                              <span className="mt-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-500/15 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                <Clock className="h-2.5 w-2.5" />Por aprovar
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 max-w-[140px] truncate text-muted-foreground">{r.obs}</td>
                          {comAcoes && (
                            <td className="sticky right-0 bg-card px-1 py-1.5">
                              {escreve && (
                                <span className="flex items-center justify-end gap-1">
                                  {onPassar && !pendentes?.has(r.id!) && (
                                    <button type="button" title="Passar a negócio (Carteira)" aria-label="Passar a negócio"
                                      onClick={e => { e.stopPropagation(); onPassar(r.id!); }}
                                      className="inline-flex items-center gap-0.5 whitespace-nowrap rounded border border-border px-1.5 py-1 text-[10px] font-medium hover:bg-muted">
                                      Negócio<ArrowRight className="h-3 w-3" />
                                    </button>
                                  )}
                                  {onDelete && <RowDeleteButton onDelete={() => onDelete(r.id!)} />}
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Funil visual */}
      <div className="order-2 xl:order-3 bg-card border border-border rounded-lg p-4">
        <div className="grid grid-cols-3 gap-0 items-end">
          {(['Frio', 'Morno', 'Quente'] as FunilStatus[]).map((status, idx) => {
            const cfg = STATUS_CONFIG[status];
            const count = counts[status];
            const pct = Math.round((count / total) * 100);
            const barHeight = Math.max(20, Math.round((count / Math.max(...Object.values(counts), 1)) * 80));
            return (
              <div key={status} className="flex flex-col items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">{status}</span>
                <span className="text-lg font-bold" style={{ color: cfg.color }}>{count}</span>
                <div className="w-full relative flex items-end justify-center" style={{ height: '80px' }}>
                  {/* Trapézio usando clip-path */}
                  <div
                    className="w-full transition-all duration-500"
                    style={{
                      height: `${barHeight}px`,
                      backgroundColor: cfg.color,
                      opacity: 0.85,
                      clipPath: idx === 0
                        ? 'polygon(5% 0%, 95% 0%, 100% 100%, 0% 100%)'
                        : idx === 1
                        ? 'polygon(0% 0%, 100% 0%, 95% 100%, 5% 100%)'
                        : 'polygon(5% 0%, 95% 0%, 100% 100%, 0% 100%)',
                    }}
                  />
                </div>
                <span className="text-[10px] text-muted-foreground">{pct}% do total</span>
              </div>
            );
          })}
        </div>
        {/* Setas entre blocos */}
        <div className="grid grid-cols-3 mt-1">
          <div />
          <div className="flex justify-between px-2">
            <span className="text-muted-foreground text-lg">→</span>
            <span className="text-muted-foreground text-lg">→</span>
          </div>
          <div />
        </div>
      </div>
    </div>
  );
}
