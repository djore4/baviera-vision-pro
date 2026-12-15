import { Link, Navigate } from 'react-router-dom';
import { CalendarDays, Coins, FileWarning, Users, Zap, type LucideIcon } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { KAIZEN_TAB_KEYS, TABS } from '@/lib/permissions';
import { cn } from '@/lib/utils';

/* ── Kaizen (Vendas VN) ───────────────────────────────────────────────────────
 * O que é preciso controlar de perto e é lateral à operação: Bizagi, Leads CME,
 * Multas, Escala e Performance, como sub-tabs. Cada sub-tab mantém a sua permissão (a guarda de rota é a de cada um, ver App.tsx).
 * ──────────────────────────────────────────────────────────────────────────── */

const KAIZEN_ICONS: Record<string, LucideIcon> = { bizagi: FileWarning, 'leads-cme': Zap, multas: Coins, escala: CalendarDays, vendedores: Users };

/* Descrição de cada sub-tab, ao lado do seletor (como no cabeçalho das Demos). */
const DESCRICAO: Record<string, string> = {
  bizagi: 'Negócios com data de fecho e ainda sem processo Bizagi.',
  'leads-cme': 'BEV em carteira e abertura da lead CME (wallbox BMW).',
  multas: 'Multas de equipa do ciclo em curso.',
  vendedores: 'Performance dos vendedores: retails, carteira, mix e prazos.',
  escala: 'Escala mensal da equipa VN: stand, apoio, folgas e férias.',
};

/** Seletor dos sub-tabs do Kaizen (Bizagi | Leads CME | Multas | Escala | Performance), com o mesmo desenho do
 *  seletor de vistas das Demos. Só mostra os sub-tabs a que a pessoa tem acesso; o atual
 *  aparece sempre, para o topo ter sempre a mesma forma. */
export function KaizenNav({ atual, className }: { atual: string; className?: string }) {
  const { canView } = usePermissions();
  const subs = KAIZEN_TAB_KEYS.map(k => TABS.find(t => t.key === k))
    .filter((t): t is NonNullable<typeof t> => !!t && (canView(t.key) || t.key === atual));
  return (
    <nav aria-label="Kaizen" className={cn('flex h-8 w-fit min-w-0 shrink-0 overflow-hidden rounded-md border bg-card', className)}>
      {subs.map(t => {
        const Icone = KAIZEN_ICONS[t.key];
        const ativo = t.key === atual;
        return (
          <Link key={t.key} to={t.path} aria-current={ativo ? 'page' : undefined}
            className={cn('inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold transition-colors sm:px-3',
              ativo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
            {Icone && <Icone className="h-3.5 w-3.5" />}{t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Moldura do Kaizen à volta de um sub-tab: seletor dos sub-tabs e o conteúdo. */
export function KaizenLayout({ atual, children }: { atual: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="space-y-3 px-4 pt-4 lg:px-6">
        <header className="flex h-8 items-center gap-3">
          <h1 className="sr-only">Kaizen</h1>
          <KaizenNav atual={atual} />
          <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground md:block">{DESCRICAO[atual]}</p>
        </header>
      </div>
      <div>{children}</div>
    </div>
  );
}

/** /kaizen → primeiro sub-tab a que a pessoa tem acesso (ou o primeiro tab acessível da app). */
export function KaizenIndex() {
  const { canView } = usePermissions();
  const alvo = KAIZEN_TAB_KEYS.map(k => TABS.find(t => t.key === k)).find(t => t && canView(t.key));
  const fallback = TABS.find(t => canView(t.key));
  return <Navigate to={(alvo ?? fallback)?.path ?? '/'} replace />;
}
