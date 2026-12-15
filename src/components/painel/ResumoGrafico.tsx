import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ROTULO_CURTO, type AlertaGrupo, type RegraId, type Severidade } from '@/lib/painel';

/* ── Gráfico resumo do Diário ────────────────────────────────────────────────
 * Uma barra por regra com pendências, partida por severidade (urgente / a tratar /
 * informação). Cada barra é um botão: carregar mostra a lista (cartão) dessa regra
 * (várias podem estar ativas); carregar outra vez esconde-a.
 * Desenhado para o fundo escuro do cabeçalho.
 * ──────────────────────────────────────────────────────────────────────────── */

const SEGMENTOS: { sev: Severidade; rotulo: string; cor: string }[] = [
  { sev: 'alta', rotulo: 'Urgente', cor: 'bg-red-400' },
  { sev: 'media', rotulo: 'A tratar', cor: 'bg-amber-300' },
  { sev: 'info', rotulo: 'Informação', cor: 'bg-sky-300' },
];

interface Props {
  grupos: AlertaGrupo[];
  selecao: Set<RegraId>;
  onAlternar: (id: RegraId) => void;
  onLimparFiltro: () => void;
}

export function ResumoGrafico({ grupos, selecao, onAlternar, onLimparFiltro }: Props) {
  const linhas = grupos.filter(g => g.itens.length > 0).map(g => {
    const n = { alta: 0, media: 0, info: 0 } as Record<Severidade, number>;
    for (const i of g.itens) n[i.severidade]++;
    return { id: g.regra.id, titulo: g.regra.titulo, total: g.itens.length, n };
  });
  const max = Math.max(1, ...linhas.map(l => l.total));
  const filtrado = selecao.size > 0;

  return (
    <div className="flex h-full flex-col rounded-xl border border-white/10 bg-white/[0.05] p-3" data-testid="painel-grafico">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white/70">Pendências por tema</h2>
        {filtrado ? (
          <button type="button" onClick={onLimparFiltro} data-testid="grafico-limpar-filtro"
            className="inline-flex items-center gap-1 rounded-md bg-white/15 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-white/25">
            <X className="h-3 w-3" /> Tirar filtro
          </button>
        ) : <span className="text-[11px] text-white/50">Carrega num tema para ver a lista</span>}
      </div>

      {linhas.length === 0 ? (
        <p className="grid flex-1 place-items-center py-4 text-sm text-white/60">Sem pendências.</p>
      ) : (
        <ul className="mt-2 space-y-0.5">
          {linhas.map(l => {
            const ativo = selecao.has(l.id);
            const partes = SEGMENTOS.filter(s => l.n[s.sev] > 0).map(s => `${l.n[s.sev]} ${s.rotulo.toLowerCase()}`).join(', ');
            return (
              <li key={l.id}>
                <button type="button" onClick={() => onAlternar(l.id)} aria-pressed={ativo}
                  data-testid={`grafico-${l.id}`} title={`${l.titulo}: ${partes}`}
                  aria-label={`${ROTULO_CURTO[l.id]}: ${l.total} (${partes})`}
                  className={cn(
                    'grid w-full grid-cols-[8.5rem_1fr_2rem] items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50',
                    ativo ? 'bg-white/20' : 'hover:bg-white/10',
                    filtrado && !ativo && 'opacity-50 hover:opacity-100')}>
                  <span className="truncate text-xs text-white/85">{ROTULO_CURTO[l.id]}</span>
                  <span className="flex h-2.5 gap-0.5" style={{ width: `${(l.total / max) * 100}%` }}>
                    {SEGMENTOS.filter(s => l.n[s.sev] > 0).map(s => (
                      <span key={s.sev} className={cn('h-full first:rounded-l-sm last:rounded-r', s.cor)} style={{ flexGrow: l.n[s.sev] }} />
                    ))}
                  </span>
                  <span className="text-right text-xs font-semibold tabular-nums text-white">{l.total}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-2 text-[10px] text-white/60" aria-hidden>
        {SEGMENTOS.map(s => (
          <span key={s.sev} className="inline-flex items-center gap-1"><span className={cn('h-2 w-2 rounded-sm', s.cor)} />{s.rotulo}</span>
        ))}
      </div>
    </div>
  );
}
