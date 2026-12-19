import type { ReactNode } from 'react';
import { Briefcase, Factory, Truck, type LucideIcon } from 'lucide-react';
import { SubTabsHeader, SubTabsNav } from '@/components/SubTabs';

/* ── Negócio VN: Entregas | Produção | Carteira ───────────────────────────────
 * Três sub-tabs com o mesmo seletor do Kaizen e das Demos. Entregas e Produção
 * partilham a barra de meses (só passado e presente); a Carteira é o futuro e não
 * tem período. Todos com a permissão do tab Negócio VN (ver App.tsx).
 * ──────────────────────────────────────────────────────────────────────────── */

export type SubTabNegocio = 'entregas' | 'producao' | 'carteira';

const ITENS: { key: SubTabNegocio; label: string; Icone: LucideIcon; descricao: string }[] = [
  { key: 'entregas', label: 'Entregas', Icone: Truck, descricao: 'Retails do período e o que ainda está previsto entregar, contra os objetivos.' },
  { key: 'producao', label: 'Produção', Icone: Factory, descricao: 'Negócios fechados no período (data de negócio), por responsável e contra o objetivo.' },
  { key: 'carteira', label: 'Carteira', Icone: Briefcase, descricao: 'Negócios fechados e ainda por entregar, hoje, pelo mês de entrega.' },
];

export function NegocioLayout({ atual, children }: { atual: SubTabNegocio; children: ReactNode }) {
  const itens = ITENS.map(({ key, label, Icone }) => ({ key, label, Icone, to: `/negocio/${key}` }));
  return (
    <div className="space-y-3">
      <SubTabsHeader titulo="Negócio VN"
        nav={<SubTabsNav label="Negócio VN" itens={itens} atual={atual} />}
        descricao={ITENS.find(i => i.key === atual)?.descricao} />
      <div>{children}</div>
    </div>
  );
}
