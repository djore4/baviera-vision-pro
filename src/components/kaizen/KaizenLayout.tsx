import { Link, Navigate } from 'react-router-dom';
import { CalendarDays, Coins, Zap, type LucideIcon } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useEscalaHoje, useResumoLeadsCme, useResumoMultas } from '@/hooks/useKaizen';
import { KAIZEN_TAB_KEYS, TABS } from '@/lib/permissions';
import { cn } from '@/lib/utils';

/* ── Kaizen (Vendas VN) ───────────────────────────────────────────────────────
 * O que é preciso controlar de perto e é lateral à operação: Leads CME, Multas e
 * Escala, como sub-tabs. No topo, um indicador de cada um (só os que a pessoa vê)
 * para se perceber de relance o que está a derrapar. Cada sub-tab mantém a sua
 * permissão (a guarda de rota é a de cada um, ver App.tsx).
 * ──────────────────────────────────────────────────────────────────────────── */

const KAIZEN_ICONS: Record<string, LucideIcon> = { 'leads-cme': Zap, multas: Coins, escala: CalendarDays };

const eur = (n: number) => `${Math.round(n).toLocaleString('pt-PT')} €`;

function Indicador({ to, ativo, icon: Icon, titulo, valor, detalhe, alerta }: {
  to: string; ativo: boolean; icon: LucideIcon; titulo: string; valor: string; detalhe: string; alerta?: boolean;
}) {
  return (
    <Link to={to} className={cn(
      'block rounded-xl border bg-card p-3 transition-colors hover:border-primary',
      ativo && 'border-primary',
    )}>
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />{titulo}
      </p>
      <p className={cn('mt-1 text-2xl font-black tabular-nums', alerta && 'text-red-600')}>{valor}</p>
      <p className="truncate text-xs text-muted-foreground" title={detalhe}>{detalhe}</p>
    </Link>
  );
}

function Resumo({ atual }: { atual: string }) {
  const { canView } = usePermissions();
  const leads = useResumoLeadsCme();
  const multas = useResumoMultas();
  const escala = useEscalaHoje();
  const path = (k: string) => TABS.find(t => t.key === k)?.path ?? '/kaizen';

  const cards: React.ReactNode[] = [];
  if (canView('leads-cme')) {
    cards.push(
      <Indicador key="leads" to={path('leads-cme')} ativo={atual === 'leads-cme'} icon={Zap} titulo="Leads CME atrasadas"
        valor={leads ? String(leads.atrasada) : '—'} alerta={!!leads && leads.atrasada > 0}
        detalhe={leads ? `${leads.abrir} para abrir agora · ${leads.total} BEV em carteira` : 'A carregar…'} />,
    );
  }
  if (canView('multas')) {
    cards.push(
      <Indicador key="multas" to={path('multas')} ativo={atual === 'multas'} icon={Coins} titulo="Multas do ciclo"
        valor={multas ? eur(multas.total) : '—'}
        detalhe={multas ? (multas.n ? `${multas.n} lançada${multas.n === 1 ? '' : 's'} · lidera ${multas.topo?.resp} (${eur(multas.topo?.total ?? 0)})` : 'Nenhuma multa neste ciclo') : 'A carregar…'} />,
    );
  }
  if (canView('escala')) {
    const fora = escala?.ausentes ?? [];
    cards.push(
      <Indicador key="escala" to={path('escala')} ativo={atual === 'escala'} icon={CalendarDays} titulo="Ausentes hoje"
        valor={escala ? String(fora.length) : '—'}
        detalhe={escala
          ? [fora.map(a => `${a.ini} (${a.motivo.toLowerCase()})`).join(', ') || 'Equipa completa',
             escala.stand.length ? `Stand: ${escala.stand.join(', ')}` : ''].filter(Boolean).join(' · ')
          : 'Sem escala para hoje'} />,
    );
  }
  if (cards.length === 0) return null;
  return <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{cards}</div>;
}

/* Descrição de cada sub-tab, ao lado do seletor (como no cabeçalho das Demos). */
const DESCRICAO: Record<string, string> = {
  'leads-cme': 'BEV em carteira e abertura da lead CME (wallbox BMW).',
  multas: 'Multas de equipa do ciclo em curso.',
  escala: 'Escala mensal da equipa VN: stand, apoio, folgas e férias.',
};

/** Seletor dos sub-tabs do Kaizen (Leads CME | Multas | Escala), com o mesmo desenho do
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

/** Moldura do Kaizen à volta de um sub-tab: seletor dos sub-tabs, indicadores e o conteúdo. */
export function KaizenLayout({ atual, children }: { atual: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="space-y-3 px-4 pt-4 lg:px-6">
        <header className="flex h-8 items-center gap-3">
          <h1 className="sr-only">Kaizen</h1>
          <KaizenNav atual={atual} />
          <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground md:block">{DESCRICAO[atual]}</p>
        </header>
        <Resumo atual={atual} />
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
