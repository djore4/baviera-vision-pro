import { Navigate } from 'react-router-dom';
import { SubTabsHeader, SubTabsNav } from '@/components/SubTabs';
import { CalendarDays, Coins, FileWarning, Users, Zap, type LucideIcon } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useResumoLeadsCme } from '@/hooks/useKaizen';
import { KAIZEN_TAB_KEYS, TABS } from '@/lib/permissions';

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

/** Seletor dos sub-tabs do Kaizen (Bizagi | Leads CME | Multas | Escala | Performance): o mesmo
 *  SubTabsNav das Demos. Só mostra os sub-tabs a que a pessoa tem acesso; o atual
 *  aparece sempre, para o topo ter sempre a mesma forma. */
export function KaizenNav({ atual, className }: { atual: string; className?: string }) {
  const { canView } = usePermissions();
  // Leads CME atrasadas: o mesmo contador do item KAIZEN na barra lateral, para se ver de que sub-tab vem.
  const atrasadas = useResumoLeadsCme()?.atrasada ?? 0;
  const badgeDe = (k: string) => (k === 'leads-cme' && atrasadas > 0
    ? { badge: atrasadas, badgeTitulo: `${atrasadas} lead${atrasadas === 1 ? '' : 's'} CME atrasada${atrasadas === 1 ? '' : 's'}` }
    : {});
  const itens = KAIZEN_TAB_KEYS.map(k => TABS.find(t => t.key === k))
    .filter((t): t is NonNullable<typeof t> => !!t && (canView(t.key) || t.key === atual))
    .map(t => ({ key: t.key, label: t.label, to: t.path, Icone: KAIZEN_ICONS[t.key], ...badgeDe(t.key) }));
  return <SubTabsNav label="Kaizen" itens={itens} atual={atual} className={className} />;
}

/** Moldura do Kaizen à volta de um sub-tab: seletor dos sub-tabs e o conteúdo. */
export function KaizenLayout({ atual, children }: { atual: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <SubTabsHeader className="px-4 lg:px-6" titulo="Kaizen" nav={<KaizenNav atual={atual} />} descricao={DESCRICAO[atual]} />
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
