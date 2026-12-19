import type { ReactNode } from 'react';
import { comQoR } from '@/lib/texto';
import type { LinhaQuadro } from '@/lib/realizacao';

/* Quadro mensal de objetivos do Negócio VN: a leitura do Excel (BMW, orçamento,
 * NF/298, QoR, BEV), com a previsão de fecho de cada mês em vez do real, com uma coluna por mês do período e o total. As contas
 * estão em lib/realizacao (quadroMensal). */

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const nome = (k: string) => { const [y, m] = k.split('/'); return m ? `${MESES[Number(m) - 1]} ${y.slice(2)}` : k; };

const VERDE = 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300';
const AMBAR = 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300';
const VERM = 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300';

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toLocaleString('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const corPct = (v: number | null) => (v === null ? '' : v >= 1 ? VERDE : v >= 0.8 ? AMBAR : VERM);
const corDelta = (v: number) => (v >= 0 ? VERDE : VERM);
const sinal = (v: number) => (v > 0 ? `+${v}` : `${v}`);

type Linha = { label: string; valor: (l: LinhaQuadro) => ReactNode; cor?: (l: LinhaQuadro) => string; forte?: boolean };

const BLOCOS: { titulo: string; linhas: Linha[] }[] = [
  {
    titulo: 'Retails',
    linhas: [
      { label: 'Obj. orçamento', valor: l => l.objOrc },
      { label: 'Obj. BMW', valor: l => l.objBmw },
      { label: '110% BMW', valor: l => l.bmw110 },
      { label: 'Previsão', valor: l => l.prev, forte: true },
      { label: 'Previsão %', valor: l => pct(l.prevPct), cor: l => corPct(l.prevPct), forte: true },
      { label: 'Δ BMW', valor: l => sinal(l.deltaBmw), cor: l => corDelta(l.deltaBmw) },
      { label: 'Δ 110%', valor: l => sinal(l.delta110), cor: l => corDelta(l.delta110) },
    ],
  },
  {
    titulo: 'Faturas',
    linhas: [
      { label: 'NF VN', valor: l => l.nf, forte: true },
      {
        label: 'NF / 298',
        valor: l => (l.nfPor298 === null ? '—' : l.nfPor298.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
        cor: l => (l.nfPor298 === null ? '' : l.nfPor298 >= 1 ? VERDE : AMBAR),
      },
    ],
  },
  {
    titulo: 'QoR',
    linhas: [
      { label: 'Objetivo', valor: l => l.qorObj },
      { label: 'Previsão', valor: l => l.qorPrev, forte: true },
      { label: '%', valor: l => pct(l.qorPct), cor: l => corPct(l.qorPct) },
    ],
  },
  {
    titulo: 'BEV',
    linhas: [
      { label: 'Objetivo', valor: l => l.bevObj },
      { label: '110%', valor: l => l.bev110 },
      { label: 'Previsão', valor: l => l.bevPrev, forte: true },
      { label: '%', valor: l => pct(l.bevPct), cor: l => corPct(l.bevPct) },
    ],
  },
];

/** `embutido`: sem moldura nem título, para ir dentro de outro cartão (a Realização vs Objetivo). */
export function QuadroObjetivos({ meses, total, hoje, embutido = false }: { meses: LinhaQuadro[]; total: LinhaQuadro; hoje: string; embutido?: boolean }) {
  // Com um só mês, a coluna Total repetia o mês: fica só o mês.
  const colunas = meses.length > 1 ? [...meses, total] : meses;
  const emCurso = meses.some(m => m.mes === hoje);
  return (
    <section className={embutido ? '' : 'rounded-xl border border-border bg-card p-4 shadow-sm'}>
      {!embutido && (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Objetivos por mês</h2>
          <span className="text-[10px] text-muted-foreground">Total VN, não responde aos filtros</span>
        </div>
      )}
      <div className="overflow-x-auto">
        {/* Largura do conteúdo, encostada à esquerda: no desktop os números ficam junto das etiquetas. */}
        <table className="w-auto text-xs tabular-nums border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-card" />
              {colunas.map(c => (
                <th key={c.mes} scope="col"
                  className={`min-w-[4.5rem] px-2 py-1 text-right font-semibold whitespace-nowrap ${c.mes === 'total' ? 'border-l-2 border-border' : ''}`}>
                  {c.mes === 'total' ? 'Total' : `${nome(c.mes)}${c.mes === hoje ? '*' : ''}`}
                </th>
              ))}
            </tr>
          </thead>
          {BLOCOS.map(b => (
            <tbody key={b.titulo}>
              <tr>
                <th colSpan={colunas.length + 1} scope="rowgroup"
                  className="pt-3 pb-1 text-left text-[10px] font-bold uppercase tracking-wide text-primary">{comQoR(b.titulo)}</th>
              </tr>
              {b.linhas.map(ln => (
                <tr key={ln.label} className="border-t border-border">
                  <th scope="row" className={`sticky left-0 z-10 bg-card pr-3 py-1 text-left whitespace-nowrap ${ln.forte ? 'font-semibold' : 'font-medium text-muted-foreground'}`}>
                    {ln.label}
                  </th>
                  {colunas.map(c => (
                    <td key={c.mes}
                      className={`px-2 py-1 text-right whitespace-nowrap ${ln.forte || c.mes === 'total' ? 'font-bold' : ''} ${c.mes === 'total' ? 'border-l-2 border-border' : ''} ${ln.cor?.(c) ?? ''}`}>
                      {ln.valor(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">
        Previsão de fecho: retails já feitos mais a carteira e as matrículas previstas entregar no mês (sem ajustes excecionais).
        {emCurso && ' * Mês em curso.'}
      </p>
    </section>
  );
}
