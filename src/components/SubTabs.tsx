import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ── Seletor de sub-tabs ──────────────────────────────────────────────────────
 * Um só desenho para escolher sub-tabs/vistas dentro de um tab (Kaizen, Demos): botões
 * segmentados com ícone, o atual a azul. SubTabsHeader junta o seletor, uma linha de
 * descrição e as ações à direita, com o mesmo espaço por cima em todos os tabs (afasta o
 * seletor da barra do topo e da grinalda que pende dela). Altura fixa (h-8): o conteúdo
 * começa sempre à mesma altura ao trocar de sub-tab.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface SubTabItem {
  key: string;
  label: string;
  to: string;
  Icone?: LucideIcon;
}

export function SubTabsNav({ label, itens, atual, className }: {
  label: string; itens: SubTabItem[]; atual: string; className?: string;
}) {
  return (
    <nav aria-label={label} className={cn('flex h-8 w-fit min-w-0 shrink-0 overflow-hidden rounded-md border bg-card', className)}>
      {itens.map(({ key, label: texto, to, Icone }) => {
        const ativo = key === atual;
        return (
          <Link key={key} to={to} aria-current={ativo ? 'page' : undefined}
            className={cn('inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold transition-colors sm:px-3',
              ativo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
            {Icone && <Icone className="h-3.5 w-3.5" />}{texto}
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
    <div className={cn('pt-4', className)}>
      <header className="flex h-8 items-center gap-3">
        <h1 className="sr-only">{titulo}</h1>
        {nav}
        <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground md:block">{descricao}</p>
        {/* No telemóvel as ações mostram só o ícone, para o cabeçalho caber numa linha. */}
        {acoes && <div className="ml-auto flex shrink-0 items-center gap-2">{acoes}</div>}
      </header>
    </div>
  );
}
