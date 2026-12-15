import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ── Seletor de sub-tabs ──────────────────────────────────────────────────────
 * Um só desenho para escolher sub-tabs/vistas dentro de um tab (Kaizen, Demos): botões
 * segmentados com ícone, o atual a azul, e o contador vermelho do sub-tab quando há
 * pendências (o mesmo que aparece no item do tab na barra lateral). SubTabsHeader junta o seletor, uma linha de
 * descrição e as ações à direita, com o mesmo espaço por cima em todos os tabs (afasta o
 * seletor da barra do topo e da grinalda que pende dela). Altura fixa (h-8): o conteúdo
 * começa sempre à mesma altura ao trocar de sub-tab. Sem espaço, a barra desliza na horizontal
 * (nunca parte o texto em duas linhas nem alarga a página).
 * ──────────────────────────────────────────────────────────────────────────── */

export interface SubTabItem {
  key: string;
  label: string;
  to: string;
  Icone?: LucideIcon;
  /** Contador vermelho (o mesmo do item na barra lateral); 0 ou ausente = sem contador. */
  badge?: number;
  badgeTitulo?: string;
}

export function SubTabsNav({ label, itens, atual, className }: {
  label: string; itens: SubTabItem[]; atual: string; className?: string;
}) {
  // Barra deslizante: se não couber (telemóvel), desliza na horizontal em vez de alargar a página;
  // o sub-tab atual fica sempre à vista.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2;
  }, [atual]);
  return (
    <nav ref={ref} aria-label={label}
      className={cn('no-scrollbar flex h-8 w-fit min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-md border bg-card', className)}>
      {itens.map(({ key, label: texto, to, Icone, badge, badgeTitulo }) => {
        const ativo = key === atual;
        return (
          <Link key={key} to={to} aria-current={ativo ? 'page' : undefined}
            className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-xs font-semibold transition-colors sm:px-3',
              ativo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
            {Icone && <Icone className="h-3.5 w-3.5" />}{texto}
            {!!badge && badge > 0 && (
              <span className="rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-semibold leading-none text-destructive-foreground"
                title={badgeTitulo} aria-label={badgeTitulo ?? String(badge)}>
                {badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function SubTabsHeader({ titulo, nav, descricao, acoes, className }: {
  titulo: string; nav: ReactNode; descricao?: string; acoes?: ReactNode; className?: string;
}) {
  return (
    <div className={cn('min-w-0 pt-4', className)}>
      <header className="flex h-8 min-w-0 items-center gap-3">
        <h1 className="sr-only">{titulo}</h1>
        {nav}
        <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground md:block">{descricao}</p>
        {/* No telemóvel as ações mostram só o ícone, para o cabeçalho caber numa linha. */}
        {acoes && <div className="ml-auto flex shrink-0 items-center gap-2">{acoes}</div>}
      </header>
    </div>
  );
}
