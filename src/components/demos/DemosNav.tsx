import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Archive, CalendarRange, CarFront } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { cn } from '@/lib/utils';

/* ── Vistas do tab Demos ──────────────────────────────────────────────────────
 * O tab Demos junta três vistas do mesmo parque de demonstradores:
 *   Parque   (/demos)                — venda: preços, idade, prémios, reservas de venda;
 *   Agenda   (/agenda)               — utilização: quem tem que demo e quando;
 *   Vendidas (/demos?vista=vendidas) — arquivo das vendidas.
 * As permissões continuam separadas ('demos' e 'agenda' na matriz; Vendidas como até
 * aqui, com 'demos:precos'): cada pessoa só vê as vistas a que tem acesso.
 * As três vistas usam o MESMO cabeçalho (DemosHeader): barra de vistas, uma linha de
 * descrição e as ações à direita — o topo não muda de forma ao trocar de vista.
 * ──────────────────────────────────────────────────────────────────────────── */

export type VistaDemos = 'parque' | 'agenda' | 'vendidas';

export function useVistasDemos() {
  const { canView, canEdit, isAdmin, capabilities } = usePermissions();
  const parque = canView('demos');
  return {
    parque,
    agenda: canView('agenda'),
    vendidas: parque && !!capabilities.demosGestao && (isAdmin || canEdit('demos:precos')),
  };
}

const VISTAS: { key: VistaDemos; label: string; titulo: string; descricao: string; to: string; Icone: typeof CarFront }[] = [
  { key: 'parque', label: 'Parque', titulo: 'Parque de demos', descricao: 'Demos à venda: preços, idade, prémios e reservas de venda.', to: '/demos', Icone: CarFront },
  { key: 'agenda', label: 'Agenda', titulo: 'Agenda de demos', descricao: 'Quem tem que demo e quando: marcações, test drives e trocas.', to: '/agenda', Icone: CalendarRange },
  { key: 'vendidas', label: 'Vendidas', titulo: 'Viaturas vendidas', descricao: 'Arquivo: dados e preço cristalizados no momento da venda.', to: '/demos?vista=vendidas', Icone: Archive },
];

export default function DemosNav({ atual, className }: { atual: VistaDemos; className?: string }) {
  const pode = useVistasDemos();
  // A vista atual aparece sempre (mesmo que seja a única), para o topo ter sempre a mesma forma.
  const visiveis = VISTAS.filter(v => pode[v.key] || v.key === atual);
  return (
    <nav aria-label="Vistas das demos" className={cn('flex h-8 w-fit min-w-0 shrink-0 overflow-hidden rounded-md border bg-card', className)}>
      {visiveis.map(({ key, label, to, Icone }) => (
        <Link key={key} to={to} aria-current={atual === key ? 'page' : undefined}
          className={cn('inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold transition-colors sm:px-3',
            atual === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
          <Icone className="h-3.5 w-3.5" />{label}
        </Link>
      ))}
    </nav>
  );
}

/* Cabeçalho comum às três vistas: barra de vistas · descrição · ações (à direita).
 * Altura fixa (h-8) para o conteúdo começar sempre à mesma altura. */
export function DemosHeader({ atual, acoes }: { atual: VistaDemos; acoes?: ReactNode }) {
  const v = VISTAS.find(x => x.key === atual)!;
  return (
    <header className="flex h-8 items-center gap-3">
      <h1 className="sr-only">{v.titulo}</h1>
      <DemosNav atual={atual} />
      <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground md:block">{v.descricao}</p>
      {/* No telemóvel as ações mostram só o ícone, para o cabeçalho caber numa linha. */}
      {acoes && <div className="ml-auto flex shrink-0 items-center gap-2">{acoes}</div>}
    </header>
  );
}
