import type { ReactNode } from 'react';
import type { Realizacao } from '@/lib/realizacao';

/* Gauges "Realização vs Objetivo" da WIP VN, partilhados com o Negócio VN.
 * As contas estão em lib/realizacao. */

export function GaugeSimple({ value, retailPct, previsaoPct, size = 'sm' }: { value: number; retailPct?: number; previsaoPct?: number; size?: 'sm' | 'lg' }) {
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
    <svg viewBox="0 0 120 96" className={size === 'lg' ? 'w-full max-w-[280px] h-auto' : 'w-28 h-auto'}>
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

/** Cartão com os dois gauges, tal como na WIP VN. */
export function RealizacaoCard({ realization, nota }: { realization: Realizacao; nota?: ReactNode }) {
  return (
    <div className="bg-gradient-to-br from-primary/5 to-primary/15 border-2 border-primary/30 rounded-lg p-3 h-full flex flex-col">
      <p className="text-xs font-bold text-primary uppercase mb-2 tracking-wide text-center">Realização vs Objetivo</p>
      <div className="grid grid-cols-2 flex-1">
        {/* Faturas vs objetivo Caetano */}
        <div className="flex flex-col items-center justify-between pr-3 border-r-2 border-dashed border-primary/30">
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: '#16A34A' }}>Faturas</p>
          <GaugeSimple value={realization.faturasPct} previsaoPct={realization.faturasPrevPct} size="lg" />
          <div className="grid grid-cols-3 gap-1 w-full text-center mt-1">
            <div><p className="text-base font-bold text-foreground">{realization.targetCaetano}</p><p className="text-[9px] text-muted-foreground">Orçamento</p></div>
            <div><p className="text-base font-extrabold" style={{ color: '#16A34A' }}>{realization.faturas}</p><p className="text-[9px] text-muted-foreground">Atual</p></div>
            <div><p className="text-base font-bold text-muted-foreground">{realization.faturasPrevisao}</p><p className="text-[9px] text-muted-foreground">Previsão</p></div>
          </div>
        </div>
        {/* Retails vs objetivo BMW */}
        <div className="flex flex-col items-center justify-between pl-3">
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: '#1C69D4' }}>Retails</p>
          <GaugeSimple value={realization.retailsPct} previsaoPct={realization.retailsPrevPct} size="lg" />
          <div className="grid grid-cols-4 gap-1 w-full text-center mt-1">
            <div><p className="text-base font-bold text-foreground">{realization.targetBMW}</p><p className="text-[9px] text-muted-foreground">BMW</p></div>
            <div><p className="text-base font-extrabold" style={{ color: '#1C69D4' }}>{realization.retails}</p><p className="text-[9px] text-muted-foreground">Atual</p></div>
            <div><p className="text-base font-bold text-muted-foreground">{realization.retailsPrevisao}</p><p className="text-[9px] text-muted-foreground">Previsão</p></div>
            <div><p className="text-base font-bold text-foreground">{Math.ceil(realization.targetBMW * 1.1)}</p><p className="text-[9px] text-muted-foreground">110%</p></div>
          </div>
        </div>
      </div>
      {nota && <p className="mt-2 text-[10px] text-center text-muted-foreground">{nota}</p>}
    </div>
  );
}
