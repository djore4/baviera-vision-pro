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
 * aqui, com 'demos:precos'): cada pessoa só vê as vistas a que tem acesso, e a barra
 * só aparece quando há mais do que uma.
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

const VISTAS: { key: VistaDemos; label: string; to: string; Icone: typeof CarFront }[] = [
  { key: 'parque', label: 'Parque', to: '/demos', Icone: CarFront },
  { key: 'agenda', label: 'Agenda', to: '/agenda', Icone: CalendarRange },
  { key: 'vendidas', label: 'Vendidas', to: '/demos?vista=vendidas', Icone: Archive },
];

export default function DemosNav({ atual, className }: { atual: VistaDemos; className?: string }) {
  const pode = useVistasDemos();
  const visiveis = VISTAS.filter(v => pode[v.key]);
  if (visiveis.length < 2) return null;
  return (
    <nav aria-label="Vistas das demos" className={cn('flex w-fit overflow-hidden rounded-md border bg-card', className)}>
      {visiveis.map(({ key, label, to, Icone }) => (
        <Link key={key} to={to} aria-current={atual === key ? 'page' : undefined}
          className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors',
            atual === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
          <Icone className="h-3.5 w-3.5" />{label}
        </Link>
      ))}
    </nav>
  );
}
