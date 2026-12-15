import type { ContagemResp } from '@/lib/bizagi';
import { PRAZOS } from '@/lib/painel';
import { cn } from '@/lib/utils';

/* Processos sem Bizagi por responsável: uma barra por pessoa, do pior para o melhor, dividida por
 * antiguidade (30+ dias, 15+ dias, recentes). Cada barra é um botão: clicar filtra a tabela por esse
 * responsável; clicar de novo no selecionado volta a todos. Barras em HTML (não SVG) para se ajustarem
 * à largura e funcionarem com teclado e leitores de ecrã. */

const SEGMENTOS = [
  { key: 'atrasado', label: `${PRAZOS.bizagiDias * 2}+ dias`, cls: 'bg-red-500' },
  { key: 'aviso', label: `${PRAZOS.bizagiDias}+ dias`, cls: 'bg-amber-500' },
  { key: 'recente', label: `Menos de ${PRAZOS.bizagiDias} dias`, cls: 'bg-primary/60' },
] as const;

export function GraficoBizagi({ dados, selecionado, eu, onSelect }: {
  dados: ContagemResp[];
  selecionado: string | null;
  eu: string | null;
  /** Sem onSelect o gráfico só informa: as barras não filtram (ex.: administrador, que vê sempre tudo). */
  onSelect?: (resp: string | null) => void;
}) {
  if (dados.length === 0) return null;
  const max = Math.max(...dados.map(d => d.n));
  return (
    <section className="rounded-xl border bg-card p-3" aria-label="Processos sem Bizagi por responsável">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Sem Bizagi por responsável</p>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
          {SEGMENTOS.map(s => (
            <span key={s.key} className="inline-flex items-center gap-1"><span className={cn('h-2 w-2 rounded-sm', s.cls)} />{s.label}</span>
          ))}
        </div>
        {selecionado && onSelect && (
          <button type="button" onClick={() => onSelect(null)} className="ml-auto text-[11px] font-bold text-primary hover:underline">
            Ver todos
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {dados.map(d => {
          const ativo = selecionado === d.resp;
          const apagado = !!selecionado && !ativo;
          const detalhe = SEGMENTOS.filter(s => d[s.key] > 0).map(s => `${d[s.key]} com ${s.label.toLowerCase()}`).join(', ');
          return (
            <li key={d.resp}>
              <Linha interativo={!!onSelect} ativo={ativo} onClick={() => onSelect?.(ativo ? null : d.resp)}
                title={`${d.resp}: ${d.n} sem Bizagi (${detalhe})`}
                className={cn('group grid w-full grid-cols-[3.5rem_1fr_2rem] items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors',
                  onSelect && 'hover:bg-muted',
                  ativo && 'bg-muted ring-1 ring-primary', apagado && 'opacity-40 hover:opacity-100')}>
                <span className="truncate text-xs font-bold">{d.resp}{d.resp === eu && <span className="ml-0.5 font-normal text-muted-foreground">·eu</span>}</span>
                <span className="flex h-4 overflow-hidden rounded-sm bg-muted/50" aria-hidden>
                  <span className="flex h-full" style={{ width: `${(d.n / max) * 100}%` }}>
                    {SEGMENTOS.map(s => d[s.key] > 0 && (
                      <span key={s.key} className={cn('h-full', s.cls)} style={{ width: `${(d[s.key] / d.n) * 100}%` }} />
                    ))}
                  </span>
                </span>
                <span className="text-right text-xs font-black tabular-nums">{d.n}</span>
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
