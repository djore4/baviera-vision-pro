import type { ContagemResp, UrgenciaBizagi } from '@/lib/bizagi';
import { PRAZOS } from '@/lib/painel';
import { cn } from '@/lib/utils';

/* Processos sem Bizagi por responsável: uma barra por pessoa, do pior para o melhor, dividida por
 * antiguidade (30+ dias, 15+ dias, recentes). Dois filtros por clique, que se combinam:
 *  · a barra filtra a tabela por esse responsável;
 *  · a legenda filtra por antiguidade (o segmento escolhido fica aceso nas barras, os outros apagam).
 * Clicar de novo no selecionado tira o filtro. Barras em HTML (não SVG) para se ajustarem à largura
 * e funcionarem com teclado e leitores de ecrã; com muitos responsáveis passam a 2–3 colunas. */

const SEGMENTOS = [
  { key: 'atrasado', label: `${PRAZOS.bizagiDias * 2}+ dias`, cls: 'bg-red-500' },
  { key: 'aviso', label: `${PRAZOS.bizagiDias}+ dias`, cls: 'bg-amber-500' },
  { key: 'recente', label: `Menos de ${PRAZOS.bizagiDias} dias`, cls: 'bg-primary/60' },
] as const satisfies readonly { key: UrgenciaBizagi; label: string; cls: string }[];

/** A partir de quantos responsáveis as barras passam a várias colunas em ecrãs largos. */
const MULTI_COLUNA = 6;

export function GraficoBizagi({ dados, selecionado, urgencia = null, eu, onSelect, onUrgencia }: {
  dados: ContagemResp[];
  selecionado: string | null;
  /** Antiguidade escolhida na legenda (null = todas). */
  urgencia?: UrgenciaBizagi | null;
  eu: string | null;
  /** Sem onSelect as barras só informam (não filtram). */
  onSelect?: (resp: string | null) => void;
  /** Sem onUrgencia a legenda só informa. */
  onUrgencia?: (u: UrgenciaBizagi | null) => void;
}) {
  if (dados.length === 0) return null;
  const max = Math.max(...dados.map(d => d.n));
  const filtrado = (!!selecionado && !!onSelect) || (!!urgencia && !!onUrgencia);
  return (
    <section className="rounded-xl border bg-card p-3" aria-label="Processos sem Bizagi por responsável">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Sem Bizagi por responsável</p>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Antiguidade">
          {SEGMENTOS.map(s => {
            const ativo = urgencia === s.key;
            const conteudo = <><span className={cn('h-2 w-2 rounded-sm', s.cls)} />{s.label}</>;
            return onUrgencia ? (
              <button key={s.key} type="button" aria-pressed={ativo} onClick={() => onUrgencia(ativo ? null : s.key)}
                className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                  ativo && 'bg-muted font-bold text-foreground ring-1 ring-primary',
                  !!urgencia && !ativo && 'opacity-50')}>
                {conteudo}
              </button>
            ) : (
              <span key={s.key} className="inline-flex items-center gap-1 px-1.5 text-[10px] text-muted-foreground">{conteudo}</span>
            );
          })}
        </div>
        {filtrado && (
          <button type="button" onClick={() => { onSelect?.(null); onUrgencia?.(null); }}
            className="ml-auto text-[11px] font-bold text-primary hover:underline">
            Ver todos
          </button>
        )}
      </div>
      <ul className={cn('grid gap-x-4 gap-y-0.5', dados.length > MULTI_COLUNA && 'md:grid-cols-2 2xl:grid-cols-3')}>
        {dados.map(d => {
          const ativo = selecionado === d.resp;
          const apagado = !!selecionado && !ativo;
          const n = urgencia ? d[urgencia] : d.n;
          const detalhe = SEGMENTOS.filter(s => d[s.key] > 0).map(s => `${d[s.key]} com ${s.label.toLowerCase()}`).join(', ');
          return (
            <li key={d.resp}>
              <Linha interativo={!!onSelect} ativo={ativo} onClick={() => onSelect?.(ativo ? null : d.resp)}
                title={`${d.resp}: ${d.n} sem Bizagi (${detalhe})`}
                className={cn('group grid w-full grid-cols-[3.5rem_1fr_2rem] items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors sm:py-1',
                  onSelect && 'hover:bg-muted',
                  ativo && 'bg-muted ring-1 ring-primary', apagado && 'opacity-40 hover:opacity-100')}>
                <span className="truncate text-xs font-bold">{d.resp}{d.resp === eu && <span className="ml-0.5 font-normal text-muted-foreground">·eu</span>}</span>
                <span className="flex h-4 overflow-hidden rounded-sm bg-muted/50" aria-hidden>
                  <span className="flex h-full transition-[width] duration-300" style={{ width: `${(d.n / max) * 100}%` }}>
                    {SEGMENTOS.map(s => d[s.key] > 0 && (
                      <span key={s.key} className={cn('h-full transition-opacity', s.cls, urgencia && urgencia !== s.key && 'opacity-15')}
                        style={{ width: `${(d[s.key] / d.n) * 100}%` }} />
                    ))}
                  </span>
                </span>
                <span className={cn('text-right text-xs font-black tabular-nums', n === 0 && 'text-muted-foreground')}>{n}</span>
              </Linha>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* Uma linha do gráfico: botão quando filtra, bloco simples quando só informa. */
function Linha({ interativo, ativo, onClick, title, className, children }: {
  interativo: boolean; ativo: boolean; onClick: () => void; title: string; className: string; children: React.ReactNode;
}) {
  return interativo
    ? <button type="button" aria-pressed={ativo} onClick={onClick} title={title} className={className}>{children}</button>
    : <div title={title} className={className}>{children}</div>;
}
