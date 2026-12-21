import { useState, type ReactNode } from 'react';
import { comQoR } from '@/lib/texto';
import { ChevronDown } from 'lucide-react';
import type { Realizacao } from '@/lib/realizacao';

/* Gauges "Realização vs Objetivo" da WIP VN, partilhados com o Negócio VN.
 * As contas estão em lib/realizacao. */

export function GaugeSimple({ value, retailPct, previsaoPct, size = 'sm', className, recortado = false }: { value: number; retailPct?: number; previsaoPct?: number; size?: 'sm' | 'lg'; className?: string; recortado?: boolean }) {
  // Escala fixa a 120% — o arco, as zonas e a marca dos 100% param sempre aqui.
  const maxVal = 120;
  // O ponteiro, esse, continua a rodar para lá do fim quando o valor ultrapassa
  // os 120% (overshoot divertido); limitado a 200% para não dar a volta completa.
  const needlePct = Math.min(Math.max(value, 0), 200);
  const color = value >= 100 ? '#16A34A' : value >= 80 ? '#F59E0B' : '#DC2626';
  const cx = 60, cy = 60, r = 50;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const arcPoint = (pct: number) => { const ang = -180 + (pct / maxVal) * 180; return { x: cx + r * Math.cos(toRad(ang)), y: cy + r * Math.sin(toRad(ang)) }; };
  const describeArc = (s: number, e: number) => {
    const sp = arcPoint(s); const ep = arcPoint(e);
    const sweep = ((e - s) / maxVal) * 180;
    return `M ${sp.x} ${sp.y} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${ep.x} ${ep.y}`;
  };
  const needleAng = -180 + (needlePct / maxVal) * 180;
  const mark100Ang = -180 + (100 / maxVal) * 180;
  const mark100Inner = { x: cx + 43 * Math.cos(toRad(mark100Ang)), y: cy + 43 * Math.sin(toRad(mark100Ang)) };
  const mark100Outer = { x: cx + 57 * Math.cos(toRad(mark100Ang)), y: cy + 57 * Math.sin(toRad(mark100Ang)) };
  const zone80 = Math.min(80, maxVal);
  const zone100 = Math.min(100, maxVal);
  const retailClamped = retailPct != null ? Math.min(Math.max(retailPct, 0), maxVal) : null;
  const retailAng = retailClamped != null ? -180 + (retailClamped / maxVal) * 180 : null;
  const retailInner = retailAng != null ? { x: cx + 42 * Math.cos(toRad(retailAng)), y: cy + 42 * Math.sin(toRad(retailAng)) } : null;
  const retailOuter = retailAng != null ? { x: cx + 58 * Math.cos(toRad(retailAng)), y: cy + 58 * Math.sin(toRad(retailAng)) } : null;
  // Ponto da previsão sobre o arco, na cor da fonte "Previsão" (muted-foreground).
  const previsaoClamped = previsaoPct != null ? Math.min(Math.max(previsaoPct, 0), maxVal) : null;
  const previsaoPoint = previsaoClamped != null ? arcPoint(previsaoClamped) : null;
  return (
    // `recortado`: sem a margem vazia por baixo do arco (o ponteiro pode sair, overflow visível).
    <svg viewBox={recortado ? '0 2 120 72' : '0 0 120 96'} overflow="visible" className={className ?? (size === 'lg' ? 'w-full max-w-[280px] h-auto' : 'w-28 h-auto')}>
      <path d={describeArc(0, maxVal)} fill="none" stroke="hsl(var(--border))" strokeWidth="8" strokeLinecap="round" />
      <path d={describeArc(0, zone80)} fill="none" stroke="#DC262640" strokeWidth="8" strokeLinecap="round" />
      {zone80 < zone100 && <path d={describeArc(zone80, zone100)} fill="none" stroke="#F59E0B40" strokeWidth="8" strokeLinecap="round" />}
      {maxVal > 100 && <path d={describeArc(zone100, maxVal)} fill="none" stroke="#16A34A40" strokeWidth="8" strokeLinecap="round" />}
      {maxVal > 100 && <line x1={mark100Inner.x} y1={mark100Inner.y} x2={mark100Outer.x} y2={mark100Outer.y} stroke="hsl(var(--foreground))" strokeWidth="1.5" opacity={0.5} />}
      {retailInner && retailOuter && <line x1={retailInner.x} y1={retailInner.y} x2={retailOuter.x} y2={retailOuter.y} stroke="#1C69D4" strokeWidth="2" strokeLinecap="round" />}
      {previsaoPoint && <circle cx={previsaoPoint.x} cy={previsaoPoint.y} r="4" fill="hsl(var(--muted-foreground))" stroke="hsl(var(--card))" strokeWidth="1.2" />}
      <line x1={cx} y1={cy} x2={cx + 40 * Math.cos(toRad(needleAng))} y2={cy + 40 * Math.sin(toRad(needleAng))} stroke={color} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="3" fill={color} />
      <text x={cx} y="52" textAnchor="middle" fontSize="11" fontWeight="bold" fill={color}>{value}%</text>
    </svg>
  );
}

/** Cartão com os gauges da WIP VN; com `qorBev`, mais os gauges QoR e BEV (2 × 2).
 * `largo` (com `qorBev`): em ecrã grande, os quatro gauges numa só linha.
 * `compacto`: no desktop, gauges mais pequenos e menos espaço vazio.
 * `anexo` aparece por baixo, colapsado, atrás do botão `anexoTitulo`. */
export function RealizacaoCard({ realization, nota, qorBev = false, largo = false, compacto = false, anexo, anexoTitulo = 'Detalhe' }: {
  realization: Realizacao; nota?: ReactNode; qorBev?: boolean; largo?: boolean; compacto?: boolean; anexo?: ReactNode; anexoTitulo?: string;
}) {
  const r = realization;
  // Linha única em xl: separadores verticais entre os quatro, sem o separador horizontal.
  const xl = qorBev && largo;
  const SEP = 'xl:pr-3 xl:border-r-2 xl:border-dashed xl:border-r-primary/30';
  const [aberto, setAberto] = useState(false);
  return (
    <div className="bg-gradient-to-br from-primary/5 to-primary/15 border-2 border-primary/30 rounded-lg p-3 h-full flex flex-col">
      <p className="text-xs font-bold text-primary uppercase mb-2 tracking-wide text-center">Realização vs Objetivo</p>
      <div className={`grid grid-cols-2 flex-1 ${qorBev ? 'gap-y-3' : ''} ${xl ? 'xl:grid-cols-4 xl:gap-y-0' : ''}`}>
        {/* Faturas vs objetivo Caetano */}
        <GaugeBloco titulo="Faturas" cor="#7C3AED" pct={r.faturasPct} prevPct={r.faturasPrevPct} lado="esq" compacto={compacto}
          stats={[['Orçamento', r.targetCaetano], ['Atual', r.faturas], ['Previsão', r.faturasPrevisao, r.faturasPrevPct]]} />
        {/* Retails vs objetivo BMW */}
        <GaugeBloco titulo="Retails" cor="#1C69D4" pct={r.retailsPct} prevPct={r.retailsPrevPct} lado="dir" compacto={compacto} extra={xl ? SEP : ''}
          stats={[['BMW', r.targetBMW], ['Atual', r.retails], ['Previsão', r.retailsPrevisao, r.retailsPrevPct], ['110%', Math.ceil(r.targetBMW * 1.1)]]}
          nota={r.retailsAjuste !== 0 ? `Atual inclui ajuste excecional de ${r.retailsAjuste > 0 ? '+' : '−'}${Math.abs(r.retailsAjuste)}` : undefined} />
        {qorBev && (
          <>
            <GaugeBloco titulo="QoR" cor="#F59E0B" pct={r.qor.pct} prevPct={r.qor.prevPct} lado="esq" compacto={compacto} topo extra={xl ? 'xl:pt-0 xl:border-t-0 xl:pl-3' : ''}
              stats={[['Objetivo', r.qor.target], ['Atual', r.qor.atual], ['Previsão', r.qor.previsao, r.qor.prevPct]]} />
            <GaugeBloco titulo="BEV" cor="#16A34A" pct={r.bev.pct} prevPct={r.bev.prevPct} lado="dir" compacto={compacto} topo extra={xl ? 'xl:pt-0 xl:border-t-0' : ''}
              stats={[['Objetivo', r.bev.target], ['Atual', r.bev.atual], ['Previsão', r.bev.previsao, r.bev.prevPct]]} />
          </>
        )}
      </div>
      {nota && <p className="mt-2 text-[10px] text-center text-muted-foreground">{nota}</p>}
      {anexo && (
        <div className="mt-3 border-t border-t-primary/20 pt-2">
          <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto}
            className="flex w-full items-center justify-center gap-1 rounded py-1 text-[11px] font-semibold uppercase tracking-wide text-primary hover:bg-primary/10">
            {anexoTitulo}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${aberto ? 'rotate-180' : ''}`} />
          </button>
          {aberto && <div className="mt-2 rounded-md bg-card p-2">{anexo}</div>}
        </div>
      )}
    </div>
  );
}

/** Um gauge com título e a linha de números por baixo (o 1.º é o objetivo, o 2.º o atual, a cor do título).
 *  Um 3.º elemento num número (a previsão) é a % do objetivo, mostrada entre parênteses. */
function GaugeBloco({ titulo, cor, pct, prevPct, stats, lado, topo = false, extra = '', compacto = false, nota }: {
  titulo: string; cor: string; pct: number; prevPct: number; stats: [string, number, number?][]; lado: 'esq' | 'dir'; topo?: boolean; extra?: string; compacto?: boolean;
  /** Linha pequena por baixo dos números (ex.: ajuste excecional incluído no atual). */
  nota?: string;
}) {
  const borda = lado === 'esq' ? 'pr-3 border-r-2 border-dashed border-primary/30' : 'pl-3';
  return (
    <div className={`flex flex-col items-center justify-between ${borda} ${topo ? 'pt-3 border-t border-t-primary/20' : ''} ${extra}`}>
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: cor }}>{comQoR(titulo)}</p>
      <GaugeSimple value={pct} previsaoPct={prevPct} size="lg" recortado={compacto}
        className={compacto ? 'w-full max-w-[280px] xl:max-w-[230px] h-auto overflow-visible' : undefined} />
      <div className={`grid gap-1 w-full text-center mt-1 ${stats.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
        {stats.map(([label, v, p], i) => (
          <div key={label}>
            <p className={`text-base whitespace-nowrap ${i === 1 ? 'font-extrabold' : 'font-bold'} ${i === 2 ? 'text-muted-foreground' : i === 1 ? '' : 'text-foreground'}`}
              style={i === 1 ? { color: cor } : undefined}>
              {v}{p != null && <span className="ml-0.5 text-[10px] font-normal">({p}%)</span>}
            </p>
            <p className="text-[9px] text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      {nota && <p className="mt-0.5 text-[9px] text-center text-muted-foreground">{nota}</p>}
    </div>
  );
}
