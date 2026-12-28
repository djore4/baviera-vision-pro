import type { ReactNode } from 'react';
import { Archive, CalendarRange, CarFront, Shuffle, type LucideIcon } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { SubTabsHeader, SubTabsNav } from '@/components/SubTabs';

/* ── Vistas do tab Demos ──────────────────────────────────────────────────────
 * O tab Demos junta as vistas do mesmo parque de demonstradores:
 *   Parque   (/demos)                — venda: preços, idade, prémios, reservas de venda;
 *   Agenda   (/agenda)               — utilização: quem tem que demo e quando;
 *   Vendidas (/demos?vista=vendidas) — arquivo das vendidas.
 *   Atribuição (/demos?vista=atribuicao) — distribuição quinzenal pela equipa; só administradores.
 * As permissões continuam separadas ('demos' e 'agenda' na matriz; Vendidas como até
 * aqui, com 'demos:precos'): cada pessoa só vê as vistas a que tem acesso.
 * Todas usam o MESMO cabeçalho (DemosHeader → SubTabsHeader, igual ao do Kaizen):
 * seletor de vistas, uma linha de descrição e as ações à direita.
 * ──────────────────────────────────────────────────────────────────────────── */

export type VistaDemos = 'parque' | 'agenda' | 'vendidas' | 'atribuicao';

export function useVistasDemos() {
  const { canView, canEdit, isAdmin, capabilities } = usePermissions();
  const parque = canView('demos');
  return {
    parque,
    agenda: canView('agenda'),
    vendidas: parque && !!capabilities.demosGestao && (isAdmin || canEdit('demos:precos')),
    atribuicao: parque && isAdmin,
  };
}

const VISTAS: { key: VistaDemos; label: string; titulo: string; descricao: string; to: string; Icone: LucideIcon }[] = [
  { key: 'parque', label: 'Parque', titulo: 'Parque de demos', descricao: 'Demos à venda: preços, idade, prémios e reservas de venda.', to: '/demos', Icone: CarFront },
  { key: 'agenda', label: 'Agenda', titulo: 'Agenda de demos', descricao: 'Quem tem que demo e quando: marcações, test drives e trocas.', to: '/agenda', Icone: CalendarRange },
  { key: 'vendidas', label: 'Vendidas', titulo: 'Viaturas vendidas', descricao: 'Arquivo: dados e preço cristalizados no momento da venda.', to: '/demos?vista=vendidas', Icone: Archive },
  { key: 'atribuicao', label: 'Atribuição', titulo: 'Atribuição de viaturas', descricao: 'Quem fica com que viatura em cada quinzena. Só visível para administradores.', to: '/demos?vista=atribuicao', Icone: Shuffle },
];

export default function DemosNav({ atual, className }: { atual: VistaDemos; className?: string }) {
  const pode = useVistasDemos();
  // A vista atual aparece sempre (mesmo que seja a única), para o topo ter sempre a mesma forma.
  const itens = VISTAS.filter(v => pode[v.key] || v.key === atual).map(({ key, label, to, Icone }) => ({ key, label, to, Icone }));
  return <SubTabsNav label="Vistas das demos" itens={itens} atual={atual} className={className} />;
}

/* Cabeçalho comum a todas as vistas: o mesmo SubTabsHeader do Kaizen (seletor · descrição · ações). */
export function DemosHeader({ atual, acoes }: { atual: VistaDemos; acoes?: ReactNode }) {
  const v = VISTAS.find(x => x.key === atual)!;
  return <SubTabsHeader titulo={v.titulo} nav={<DemosNav atual={atual} />} descricao={v.descricao} acoes={acoes} />;
}
