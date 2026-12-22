import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Briefcase, Factory, Filter, Truck, type LucideIcon } from 'lucide-react';
import { SubTabsHeader, SubTabsNav } from '@/components/SubTabs';
import { usePermissions } from '@/contexts/PermissionsContext';
import { TABS } from '@/lib/permissions';

/* ── Negócio VN: Entregas | Funil | Produção | Carteira ───────────────────────
 * Quatro sub-tabs com o mesmo seletor do Kaizen e das Demos. Entregas e Produção
 * partilham a barra de meses (só passado e presente); a Carteira é o futuro e não
 * tem período. O Funil tem permissão própria ('funil'); os outros, a do tab Negócios.
 * Cada pessoa só vê os sub-tabs a que tem acesso.
 * ──────────────────────────────────────────────────────────────────────────── */

export type SubTabNegocio = 'entregas' | 'funil' | 'producao' | 'carteira';

const ITENS: { key: SubTabNegocio; tab: 'negocio' | 'funil'; label: string; Icone: LucideIcon; descricao?: string }[] = [
  { key: 'entregas', tab: 'negocio', label: 'Entregas', Icone: Truck },
  { key: 'funil', tab: 'funil', label: 'Funil', Icone: Filter },
  { key: 'producao', tab: 'negocio', label: 'Produção', Icone: Factory },
  { key: 'carteira', tab: 'negocio', label: 'Carteira', Icone: Briefcase },
];

/** O tab pode estar desativado na configuração do cliente. */
const existe = (key: string) => TABS.some(t => t.key === key);

export function NegocioLayout({ atual, children }: { atual: SubTabNegocio; children: ReactNode }) {
  const { canView } = usePermissions();
  const itens = ITENS.filter(i => existe(i.tab) && canView(i.tab)).map(({ key, label, Icone }) => ({ key, label, Icone, to: `/negocio/${key}` }));
  return (
    <div className="space-y-3">
      <SubTabsHeader titulo="Negócios"
        nav={<SubTabsNav label="Negócios" itens={itens} atual={atual} />}
        descricao={ITENS.find(i => i.key === atual)?.descricao} />
      <div>{children}</div>
    </div>
  );
}

/** /negocio → Entregas; quem só tem o Funil vai direto para ele. */
export function NegocioIndex() {
  const { canView } = usePermissions();
  return <Navigate to={!canView('negocio') && canView('funil') ? '/negocio/funil' : '/negocio/entregas'} replace />;
}
