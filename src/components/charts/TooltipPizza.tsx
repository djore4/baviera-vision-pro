import type { ReactNode } from 'react';

interface Item {
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: { fill?: string; cor?: string };
}

/** Tooltip para gráficos de pizza/donut. O Recharts não passa a cor da fatia ao tooltip da pizza e
 *  pintava o quadrado da série a preto; aqui a cor vem dos dados (`fill` ou `cor`). */
export function TooltipPizza({ active, payload, total, rotulo }: {
  active?: boolean;
  payload?: Item[];
  /** Para mostrar a % ao lado do valor. */
  total?: number;
  rotulo?: (item: Item) => ReactNode;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-2 py-1.5 text-[11px] text-popover-foreground shadow-md">
      {payload.map((p, i) => {
        const cor = p.payload?.fill ?? p.payload?.cor ?? p.color;
        const v = Number(p.value) || 0;
        return (
          <div key={i} className="flex items-center gap-1.5">
            {cor && <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: cor }} />}
            <span>{rotulo ? rotulo(p) : p.name}</span>
            <span className="ml-auto pl-2 font-semibold tabular-nums">
              {v}{total ? ` (${Math.round((v / total) * 100)}%)` : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}
