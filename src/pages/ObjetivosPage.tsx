import { useState } from 'react';
import { Construction } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { SubTabsHeader, SubTabsNav } from '@/components/SubTabs';
import ObjetivosVnPanel from '@/components/objetivos/ObjetivosVnPanel';
import ObjetivosVuPanel from '@/components/objetivos/ObjetivosVuPanel';

/* ── Objetivos (transversal) ───────────────────────────────────────────────────
 * Um só tab para os objetivos de todas as áreas. Quem tem edição no tab 'objetivos'
 * altera os que estão ativos (VN e VU); os restantes só consultam. As áreas ainda sem
 * lógica definida aparecem como "em desenvolvimento".
 * ──────────────────────────────────────────────────────────────────────────── */

export const OBJETIVOS_AREAS = [
  { key: 'vn', label: 'Vendas VN', emDesenvolvimento: false },
  { key: 'vu', label: 'Vendas VU', emDesenvolvimento: false },
  { key: 'motorrad-vn', label: 'Vendas Motorrad VN', emDesenvolvimento: true },
  { key: 'motorrad-vu', label: 'Vendas Motorrad VU', emDesenvolvimento: true },
  { key: 'finance', label: 'Finance', emDesenvolvimento: true },
  { key: 'apv', label: 'APV', emDesenvolvimento: true },
] as const;

type AreaKey = (typeof OBJETIVOS_AREAS)[number]['key'];

function EmDesenvolvimento({ area }: { area: string }) {
  return (
    <div role="status" className="max-w-xl rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-2">
      <Construction className="h-8 w-8 mx-auto text-amber-500" aria-hidden />
      <h2 className="text-sm font-semibold">{area}</h2>
      <p className="text-xs text-muted-foreground">
        Objetivos <strong>em desenvolvimento</strong>. Esta área ainda não tem objetivos definidos na plataforma.
      </p>
    </div>
  );
}

export default function ObjetivosPage() {
  const { canEdit } = usePermissions();
  const editable = canEdit('objetivos');
  const [areaKey, setAreaKey] = useState<AreaKey>('vn');
  const area = OBJETIVOS_AREAS.find(a => a.key === areaKey)!;

  return (
    <div className="space-y-4">
      <SubTabsHeader titulo="Objetivos" descricao={area.emDesenvolvimento ? 'Área em desenvolvimento: ainda sem objetivos na plataforma.' : 'Objetivos mensais da área.'}
        nav={<SubTabsNav label="Área dos objetivos" atual={areaKey} onSelect={k => setAreaKey(k as AreaKey)}
          itens={OBJETIVOS_AREAS.map(a => ({ key: a.key, label: a.emDesenvolvimento ? `${a.label} · em desenv.` : a.label }))} />} />

      {areaKey === 'vn' && <ObjetivosVnPanel editable={editable} />}
      {areaKey === 'vu' && <ObjetivosVuPanel editable={editable} />}
      {area.emDesenvolvimento && <EmDesenvolvimento area={area.label} />}
    </div>
  );
}
