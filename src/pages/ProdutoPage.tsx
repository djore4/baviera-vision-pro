import { useState } from 'react';
import { BatteryCharging, Gauge, GitCompareArrows, ListChecks, type LucideIcon } from 'lucide-react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { SubTabsHeader, SubTabsNav } from '@/components/SubTabs';
import { DadosTecnicos } from '@/components/produto/DadosTecnicos';
import { Opcionais } from '@/components/produto/Opcionais';
import { Comparador } from '@/components/produto/Comparador';
import { Calculadora } from '@/components/produto/Calculadora';

/* ── Tab Produto (Transversal) ────────────────────────────────────────────────
 * Catálogo BMW de consulta (vindo da plataforma Caetano): Dados Técnicos
 * (comparação de motorizações), Opcionais (por motorização), Comparador (entre
 * modelos) e Calculadora de carregamento. Só leitura: 'view' chega.
 * As vistas escolhem-se no seletor de sub-tabs do topo (SubTabs, o mesmo do Kaizen e
 * das Demos); cada uma monta na primeira visita e mantém o estado ao alternar.
 * ──────────────────────────────────────────────────────────────────────────── */

type Vista = 'dados' | 'opcionais' | 'comparador' | 'calculadora';
const VISTAS: { key: Vista; label: string; curto: string; icon: LucideIcon }[] = [
  { key: 'dados', label: 'Dados Técnicos', curto: 'Dados', icon: Gauge },
  { key: 'opcionais', label: 'Opcionais', curto: 'Opcionais', icon: ListChecks },
  { key: 'comparador', label: 'Comparador', curto: 'Comparar', icon: GitCompareArrows },
  { key: 'calculadora', label: 'Calculadora', curto: 'Calcular', icon: BatteryCharging },
];

const PAINEL: Record<Vista, () => JSX.Element> = {
  dados: DadosTecnicos,
  opcionais: Opcionais,
  comparador: Comparador,
  calculadora: Calculadora,
};

export default function ProdutoPage() {
  const [vista, setVista] = useState<Vista>('dados');
  const [visitadas, setVisitadas] = useState<Set<Vista>>(new Set(['dados']));

  const escolher = (v: string) => {
    setVista(v as Vista);
    setVisitadas(s => new Set(s).add(v as Vista));
  };

  return (
    <Tabs value={vista} onValueChange={escolher} className="animate-fade-in">
      <SubTabsHeader titulo="Produto" descricao="Catálogo BMW de consulta: dados técnicos, opcionais, comparador e calculadora de carregamento."
        nav={<SubTabsNav label="Vistas do produto" atual={vista} onSelect={escolher}
          itens={VISTAS.map(({ key, label, icon }) => ({ key, label, Icone: icon }))} />} />
      <div className="mx-auto max-w-6xl">
      {VISTAS.map(({ key }) => {
        const Painel = PAINEL[key];
        return (
          <TabsContent key={key} value={key} forceMount className="mt-4 data-[state=inactive]:hidden">
            {visitadas.has(key) && <Painel />}
          </TabsContent>
        );
      })}
      </div>
    </Tabs>
  );
}
