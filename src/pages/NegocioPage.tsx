import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, X } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { useData } from '@/contexts/DataContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { DetalheNegocios } from '@/components/wip/DetalheNegocios';
import { RealizacaoCard } from '@/components/wip/RealizacaoObjetivo';
import { ClickableDonutCard } from '@/components/wip/ClickableDonutCard';
import { calcRealizacao, quadroMensal } from '@/lib/realizacao';
import { QuadroObjetivos } from '@/components/negocio/QuadroObjetivos';
import { BarraMeses } from '@/components/negocio/BarraMeses';
import { mesesDaFaixa, usePeriodoNegocio } from '@/lib/periodo-meses';
import { ajusteRetails } from '@/lib/viaturas';
import { STATUS_COLORS, finCor } from '@/lib/estados-vn';
import {
  contaParaObjetivo, isEmCarteira, isEntregue, mesEntrega, mesKey, noUniverso, ponte, primeiroMesNegocio,
} from '@/lib/negocio-vn';
import type { ControlRecord, ObjetivoTotal } from '@/types/data';

/* ── Negócio VN · Entregas (só administradores) ───────────────────────────────
 * Primeiro sub-tab do Negócio VN (os outros são Produção e Carteira). A ponte da
 * carteira no topo e o eixo do mês de entrega: retails do período e o que ainda
 * está previsto entregar nesse mês. O período escolhe-se na barra de meses
 * (partilhada com a Produção). Regras em lib/negocio-vn.
 *
 * Filtro cruzado: clicar num gráfico (vendedor, estado na legenda, modelo,
 * pagamento) filtra a página toda — ponte, KPIs, os outros gráficos e a tabela.
 * Cada gráfico ignora o seu próprio filtro para manter as barras todas visíveis,
 * esbatendo as não selecionadas. Os gauges de realização são os da WIP VN mais
 * QoR e BEV: total do período, não respondem aos filtros.
 *
 * Cada negócio é Retail, Matrícula ou Carteira (as cores da WIP VN). Os negócios
 * sem data de negócio não têm categoria própria: contam como Carteira ou
 * Matrícula e só entram na ponte como saldo inicial, nunca como entrada.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Categoria única de cada negócio, usada nas séries de todos os gráficos. */
type Cat = 'retail' | 'matricula' | 'carteira';

const COR = { retail: STATUS_COLORS.Retail, matricula: STATUS_COLORS.Matricula, carteira: STATUS_COLORS.Carteira, entrada: '#8B5CF6' };
const CAT_LABEL: Record<Cat, string> = { retail: 'Retail', matricula: 'Matrícula', carteira: 'Carteira' };
const categoria = (r: ControlRecord): Cat =>
  isEntregue(r) ? 'retail' : r.status === 'Matricula' ? 'matricula' : 'carteira';
const CATS: Cat[] = ['retail', 'matricula', 'carteira'];

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const nomeMes = (k: string, comAno = false) => {
  const [y, m] = k.split('/');
  if (!m) return k;
  return `${MESES[Number(m) - 1]}${comAno ? ` ${y.slice(2)}` : ''}`;
};

/* ── Filtros cruzados ─────────────────────────────────────────────────────── */

interface Filtros {
  resp: Set<string>; cat: Set<Cat>; model: Set<string>; fin: Set<string>; mes: Set<string>;
  /** Marcas QoR / BEV / M (valor '1' quando ativas), como nos cartões da WIP VN. */
  qor: Set<string>; bev: Set<string>; m: Set<string>;
}
type Dim = keyof Filtros;
type Marca = 'qor' | 'bev' | 'm';
const MARCAS: { dim: Marca; label: string; cor: string }[] = [
  { dim: 'qor', label: 'QoR', cor: '#F59E0B' },
  { dim: 'bev', label: 'BEV', cor: '#16A34A' },
  { dim: 'm', label: 'M', cor: '#8B5CF6' },
];
const VAZIO: Filtros = { resp: new Set(), cat: new Set(), model: new Set(), fin: new Set(), mes: new Set(), qor: new Set(), bev: new Set(), m: new Set() };
const valor: Record<Dim, (r: ControlRecord) => string> = {
  resp: r => r.resp || '—',
  cat: categoria,
  model: r => r.model || '—',
  fin: r => (r.fin || '').trim() || 'N/A',
  mes: r => mesEntrega(r) || '—',
  qor: r => (r.qor === 1 ? '1' : '0'),
  bev: r => (r.bev === 1 ? '1' : '0'),
  m: r => (r.mPerf === 1 ? '1' : '0'),
};
const DIM_LABEL: Record<Dim, string> = { resp: 'Vendedor', cat: 'Estado', model: 'Modelo', fin: 'Pagamento', mes: 'Entrega', qor: 'QoR', bev: 'BEV', m: 'M' };
const isMarca = (d: Dim): d is Marca => d === 'qor' || d === 'bev' || d === 'm';

/** Aplica os filtros todos menos `excl` (o do próprio gráfico). */
function aplicar(list: ControlRecord[], f: Filtros, excl?: Dim): ControlRecord[] {
  const dims = (Object.keys(f) as Dim[]).filter(d => d !== excl && f[d].size > 0);
  if (dims.length === 0) return list;
  return list.filter(r => dims.every(d => (f[d] as Set<string>).has(valor[d](r))));
}

interface Ctx {
  f: Filtros;
  /** Clique num valor de um gráfico: seleciona só esse (Ctrl/Cmd acumula); novo clique desmarca. */
  toggle: (d: Dim, v: string, multi?: boolean) => void;
  /** Define os valores de uma dimensão de uma vez (vazio limpa). */
  definir: (d: Dim, v: string[]) => void;
  /** Registos com todos os filtros menos `excl`. */
  por: (excl?: Dim) => ControlRecord[];
  onOpen: (id: string) => void;
  /** Secção "Indicadores" aberta. */
  indicadores: boolean;
  setIndicadores: (fn: (a: boolean) => boolean) => void;
}

/* ── Peças visuais ────────────────────────────────────────────────────────── */

function Card({ title, children, className = '', action }: { title?: ReactNode; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className}`}>
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function Kpi({ label, value, color, active, onClick }: { label: string; value: ReactNode; color?: string; active?: boolean; onClick?: () => void }) {
  const cls = `rounded-xl border bg-card p-3 shadow-sm text-left ${active ? 'border-primary ring-1 ring-primary' : 'border-border'}`;
  const body = (
    <>
      <div className="text-2xl font-bold tabular-nums leading-none" style={color ? { color } : undefined}>{value}</div>
      <div className="text-[11px] font-medium text-muted-foreground mt-1">{label}</div>
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={!!active} className={`${cls} hover:bg-muted/50`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** Secção "Indicadores" com os gráficos, colapsada por defeito. */
function Colapsavel({ titulo, ctx, children }: { titulo: string; ctx: Ctx; children: ReactNode }) {
  const { indicadores: aberto, setIndicadores: setAberto } = ctx;
  return (
    <section>
      <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto}
        className="flex w-full items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold shadow-sm hover:bg-muted/50">
        <ChevronDown className={`h-4 w-4 transition-transform ${aberto ? '' : '-rotate-90'}`} />
        {titulo}
      </button>
      {aberto && <div className="mt-3">{children}</div>}
    </section>
  );
}

const dica = <span className="text-[10px] font-normal text-muted-foreground">clicar para filtrar</span>;

/** Legenda clicável: filtra a página pela categoria. */
function LegendaCat({ cats, ctx }: { cats: Cat[]; ctx: Ctx }) {
  const sel = ctx.f.cat;
  return (
    <div className="flex flex-wrap gap-x-1 gap-y-1 mt-3 text-[11px]">
      {cats.map(c => (
        <button key={c} type="button" onClick={e => ctx.toggle('cat', c, e.ctrlKey || e.metaKey)} aria-pressed={sel.has(c)}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted ${sel.has(c) ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}
          style={{ opacity: sel.size > 0 && !sel.has(c) ? 0.4 : 1 }}>
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: COR[c] }} />{CAT_LABEL[c]}
        </button>
      ))}
    </div>
  );
}

/** Barras horizontais empilhadas por categoria; cada linha filtra a página pela dimensão `dim`. */
function Barras({ dim, ctx, cats, limite, cor }: { dim: Dim; ctx: Ctx; cats: Cat[]; limite?: number; cor?: string }) {
  const list = ctx.por(dim);
  const rows = (() => {
    const map: Record<string, Record<Cat, number>> = {};
    list.forEach(r => {
      const k = valor[dim](r);
      map[k] ??= { retail: 0, matricula: 0, carteira: 0 };
      map[k][categoria(r)]++;
    });
    const out = Object.entries(map)
      .map(([name, v]) => ({ name, v, total: cats.reduce((s, c) => s + v[c], 0) }))
      .filter(r => r.total > 0)
      .sort((a, b) => b.total - a.total);
    return limite ? out.slice(0, limite) : out;
  })();
  const sel = ctx.f[dim] as Set<string>;
  const selCat = ctx.f.cat;
  const max = Math.max(1, ...rows.map(r => r.total));
  if (rows.length === 0) return <p className="py-6 text-center text-xs text-muted-foreground">Sem negócios para os filtros escolhidos.</p>;
  return (
    <div className="space-y-0.5">
      {rows.map(r => {
        const dimmed = sel.size > 0 && !sel.has(r.name);
        return (
          <button key={r.name} type="button" onClick={e => ctx.toggle(dim, r.name, e.ctrlKey || e.metaKey)} aria-pressed={sel.has(r.name)}
            className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-muted/60" style={{ opacity: dimmed ? 0.35 : 1 }}>
            <span className={`w-20 truncate text-left flex-shrink-0 ${sel.has(r.name) ? 'font-bold' : ''}`} title={r.name}>{r.name}</span>
            <span className="flex-1 min-w-0 h-3.5">
              <span className="flex h-full rounded-sm overflow-hidden" style={{ width: `${(r.total / max) * 100}%` }}>
                {cats.map(c => r.v[c] > 0 && (
                  <span key={c} title={`${CAT_LABEL[c]}: ${r.v[c]}`}
                    style={{ flex: r.v[c], background: cor ?? COR[c], opacity: selCat.size > 0 && !selCat.has(c) ? 0.25 : 1 }} />
                ))}
              </span>
            </span>
            <span className="w-7 text-right font-semibold tabular-nums flex-shrink-0">{r.total}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Método de pagamento: gráfico circular como na WIP VN; fatia ou linha filtra a página. */
function Pagamento({ ctx }: { ctx: Ctx }) {
  const list = ctx.por('fin');
  const total = list.length;
  const map: Record<string, number> = {};
  list.forEach(r => { const k = valor.fin(r); map[k] = (map[k] || 0) + 1; });
  const dados = Object.entries(map)
    .map(([name, value]) => ({ name, value, pct: Math.round((value / (total || 1)) * 100) }))
    .sort((a, b) => (a.name === 'N/A' ? 1 : b.name === 'N/A' ? -1 : b.value - a.value));
  const sel = ctx.f.fin;
  const dim = (n: string) => sel.size > 0 && !sel.has(n);
  return (
    <Card title="Método de pagamento" action={dica}>
      {dados.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">Sem negócios para os filtros escolhidos.</p>
      ) : (
        <div className="flex items-center gap-2">
          <ResponsiveContainer width="50%" height={Math.max(140, dados.length * 32 + 20)}>
            <PieChart>
              <Tooltip formatter={(value: number, name) => [`${value} (${Math.round((Number(value) / (total || 1)) * 100)}%)`, name]}
                contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
              <Pie data={dados} dataKey="value" nameKey="name" outerRadius={60} stroke="hsl(var(--background))" strokeWidth={1.5} cursor="pointer"
                onClick={(e: { name?: string }) => e?.name && ctx.toggle('fin', e.name)}>
                {dados.map((d, i) => <Cell key={d.name} fill={finCor(d.name, i)} opacity={dim(d.name) ? 0.35 : 1} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="space-y-0.5 flex-1">
            {dados.map((d, i) => (
              <button key={d.name} type="button" onClick={e => ctx.toggle('fin', d.name, e.ctrlKey || e.metaKey)} aria-pressed={sel.has(d.name)}
                className="flex w-full items-center gap-2 rounded px-1 py-0.5 hover:bg-muted/60" style={{ opacity: dim(d.name) ? 0.3 : 1 }}>
                <span className="w-2 h-2 rounded-sm flex-shrink-0" style={{ backgroundColor: finCor(d.name, i) }} />
                <span className={`text-[11px] w-10 text-left ${sel.has(d.name) ? 'font-bold' : 'font-medium'}`}>{d.name}</span>
                <span className="text-[11px] font-semibold w-7 text-right tabular-nums">{d.value}</span>
                <span className="text-[11px] text-muted-foreground w-10 text-right">({d.pct}%)</span>
              </button>
            ))}
            <div className="border-t border-border pt-1 mt-1 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold">Total</span>
              <span className="text-[11px] font-bold tabular-nums">{total}</span>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Cartões QoR / BEV / M da WIP VN: quantos negócios têm a marca; clicar filtra a página. */
function Marcas({ ctx }: { ctx: Ctx }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {MARCAS.map(({ dim, label, cor }) => {
        const list = ctx.por(dim);
        const ativo = ctx.f[dim].has('1');
        return (
          <ClickableDonutCard key={dim} title={label} color={cor} isActive={ativo}
            count={list.filter(r => valor[dim](r) === '1').length} total={list.length}
            onClick={() => ctx.definir(dim, ativo ? [] : ['1'])} />
        );
      })}
    </div>
  );
}

/** Método de pagamento com os cartões QoR / BEV / M por baixo. */
function Indicadores({ ctx }: { ctx: Ctx }) {
  return (
    <div className="space-y-2">
      <Pagamento ctx={ctx} />
      <Marcas ctx={ctx} />
    </div>
  );
}

/* ── Página ───────────────────────────────────────────────────────────────── */

export default function NegocioPage() {
  const { data } = useData();
  const { openEditor } = useRecordEditor();
  const records = useMemo(() => (data?.control ?? []).filter(noUniverso), [data]);
  const agora = new Date();
  const hoje = mesKey(agora);
  const inicio = useMemo(() => primeiroMesNegocio(records) ?? hoje, [records, hoje]);
  const [faixa, setFaixa] = usePeriodoNegocio(agora);
  const periodo = useMemo(() => mesesDaFaixa(faixa), [faixa]);

  const [f, setF] = useState<Filtros>(VAZIO);
  const [indicadores, setIndicadores] = useState(false);
  const set = useMemo(() => new Set(periodo), [periodo]);

  const toggle = (d: Dim, v: string, multi = false) => setF(prev => {
    const next = new Set(prev[d] as Set<string>);
    if (multi) { if (next.has(v)) next.delete(v); else next.add(v); }
    else if (next.size === 1 && next.has(v)) next.clear();
    else { next.clear(); next.add(v); }
    return { ...prev, [d]: next };
  });
  const limpar = (d?: Dim) => setF(prev => (d ? { ...prev, [d]: new Set() } : VAZIO));
  const definir = (d: Dim, v: string[]) => setF(prev => ({ ...prev, [d]: new Set(v) }));
  const ctx: Ctx = { f, toggle, definir, por: excl => aplicar(records, f, excl), onOpen: id => openEditor(id), indicadores, setIndicadores };

  const filtrados = useMemo(() => aplicar(records, f), [records, f]);
  const p = useMemo(() => ponte(filtrados, periodo), [filtrados, periodo]);
  const ativos = (Object.keys(f) as Dim[]).filter(d => f[d].size > 0);

  if (!data) {
    return <div className="flex h-96 items-center justify-center text-muted-foreground">Sem dados carregados</div>;
  }

  const fmtValor = (d: Dim, v: string) => (d === 'cat' ? CAT_LABEL[v as Cat] : d === 'mes' ? nomeMes(v, true) : v);

  // A ponte liga os três sub-tabs: Entradas abre a Produção e a carteira no fim abre a Carteira.
  const caixas: { k: string; v: number; sinal?: string; h: string; para?: string; atual?: boolean }[] = [
    { k: 'Carteira no início', v: p.inicio, h: `1.º dia de ${nomeMes(periodo[0])}` },
    { k: 'Entradas', v: p.entradas, sinal: '+', h: 'negócios fechados · ver Produção', para: '/negocio/producao' },
    { k: 'Entregas', v: p.entregas, sinal: '−', h: 'retails do período', atual: true },
    { k: 'Anulados', v: 0, sinal: '−', h: 'ainda não registados' },
    { k: 'Carteira no fim', v: p.fim, sinal: '=', h: `${periodo.includes(hoje) ? 'hoje' : `fim de ${nomeMes(periodo[periodo.length - 1])}`} · ver Carteira`, para: '/negocio/carteira' },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <BarraMeses valor={faixa} onChange={setFaixa} hoje={agora} anoMin={Number(inicio.slice(0, 4))} />

      {/* Filtros ativos (vindos dos cliques nos gráficos) */}
      {ativos.length > 0 && (
        <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-2 py-1.5 backdrop-blur">
          <span className="text-xs font-medium text-muted-foreground mr-1">Filtros</span>
          {ativos.map(d => (
            <button key={d} type="button" onClick={() => limpar(d)} aria-label={`Limpar filtro ${DIM_LABEL[d]}`}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90">
              {isMarca(d) ? DIM_LABEL[d] : <>{DIM_LABEL[d]}: {[...(f[d] as Set<string>)].map(v => fmtValor(d, v)).join(', ')}</>}<X className="h-3 w-3" />
            </button>
          ))}
          <button type="button" onClick={() => limpar()} className="ml-auto text-[11px] font-medium text-primary hover:underline">Limpar tudo</button>
        </div>
      )}

      {/* Ponte */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-sm">
        {caixas.map((c, i) => {
          const conteudo = (
            <>
              <div className="text-xs font-medium text-muted-foreground">{c.k}</div>
              <div className="text-3xl font-bold tabular-nums leading-tight">
                {c.sinal && <span className="mr-0.5 font-medium text-muted-foreground">{c.sinal}</span>}{c.v}
              </div>
              <div className="text-[11px] text-muted-foreground">{c.h}</div>
            </>
          );
          const cls = `p-4 text-left ${i === caixas.length - 1 ? 'col-span-2 md:col-span-1' : ''} ${c.atual ? 'bg-muted shadow-[inset_0_-3px_0_0_hsl(var(--primary))]' : 'bg-card'}`;
          return c.para
            ? <Link key={c.k} to={c.para} className={`${cls} hover:bg-muted`}>{conteudo}</Link>
            : <div key={c.k} className={cls}>{conteudo}</div>;
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Eixo: mês de entrega. Retails do período e o que ainda está previsto entregar nesse mês. Clicar num gráfico filtra a página toda (Ctrl/Cmd para juntar vários).
      </p>

      <Entregas ctx={ctx} set={set} hoje={hoje} control={data.control} objetivos={data.objetivosTotal} />
    </div>
  );
}

/** Por vendedor (com a legenda de estados) e por modelo. */
function VendedorCard({ ctx, cats }: { ctx: Ctx; cats: Cat[] }) {
  return (
    <Card title="Por vendedor" action={dica}>
      <Barras dim="resp" ctx={ctx} cats={cats} />
      <LegendaCat cats={cats} ctx={ctx} />
    </Card>
  );
}

function ModeloCard({ ctx, cats }: { ctx: Ctx; cats: Cat[] }) {
  return (
    <Card title="Por modelo" action={dica}>
      <div className="max-h-72 overflow-y-auto pr-1"><Barras dim="model" ctx={ctx} cats={cats} /></div>
    </Card>
  );
}

/** Restringe o contexto a um universo (ex.: só o período), mantendo os filtros. */
const restringir = (ctx: Ctx, filtro: (r: ControlRecord) => boolean): Ctx => ({ ...ctx, por: excl => ctx.por(excl).filter(filtro) });

function Entregas({ ctx, set, hoje, control, objetivos }: {
  ctx: Ctx; set: Set<string>; hoje: string; control: ControlRecord[];
  objetivos: ObjetivoTotal[];
}) {
  const noPeriodo = (r: ControlRecord) => set.has(mesEntrega(r)) && (isEntregue(r) || isEmCarteira(r));
  const sub = restringir(ctx, noPeriodo);
  const list = sub.por();
  const entregues = list.filter(isEntregue);
  const pendentes = list.filter(isEmCarteira);
  const retailsObj = entregues.filter(contaParaObjetivo).length + ajusteRetails(set);
  const previsao = retailsObj + pendentes.filter(contaParaObjetivoPendente).length;
  const emMat = pendentes.filter(r => r.status === 'Matricula').length;
  const realizacao = useMemo(() => calcRealizacao(control, objetivos, set), [control, objetivos, set]);
  const quadro = useMemo(() => quadroMensal(control, objetivos, [...set]), [control, objetivos, set]);
  const temFiltros = (Object.keys(ctx.f) as Dim[]).some(d => ctx.f[d].size > 0);
  const cats = CATS;
  const cat = ctx.f.cat;
  const so = (...c: Cat[]) => cat.size === c.length && c.every(x => cat.has(x));

  return (
    <div className="space-y-4">
      {pendentes.length > 0 && set.has(hoje) && (
        <div className="rounded-lg bg-muted px-3 py-2 text-xs">
          <b>{pendentes.length} viaturas ainda por entregar em {nomeMes(hoje)}</b>: {emMat} em matrícula e {pendentes.length - emMat} em carteira.
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label={`Retails para objetivo${ajusteRetails(set) ? ` (ajuste ${ajusteRetails(set)})` : ''}`} value={retailsObj} color={COR.retail}
          active={so('retail')} onClick={() => ctx.definir('cat', so('retail') ? [] : ['retail'])} />
        <Kpi label="Por entregar no período" value={pendentes.length} color={COR.carteira}
          active={so('matricula', 'carteira')} onClick={() => ctx.definir('cat', so('matricula', 'carteira') ? [] : ['matricula', 'carteira'])} />
        <Kpi label="Em matrícula" value={emMat} color={COR.matricula}
          active={so('matricula')} onClick={() => ctx.definir('cat', so('matricula') ? [] : ['matricula'])} />
        <Kpi label="Previsão" value={previsao} />
      </div>
      {/* Realização a toda a largura (quatro gauges numa linha em ecrã grande); o resto dos gráficos colapsado. */}
      <RealizacaoCard realization={realizacao} qorBev largo anexoTitulo="Objetivos por mês"
        anexo={<QuadroObjetivos meses={quadro.meses} total={quadro.total} hoje={hoje} embutido />}
        nota={temFiltros ? 'Total VN do período, como na WIP: os objetivos não são por vendedor nem modelo, por isso os gauges não respondem aos filtros.' : undefined} />
      <Colapsavel titulo="Indicadores" ctx={ctx}>
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3 items-start">
          <VendedorCard ctx={sub} cats={cats} />
          <ModeloCard ctx={sub} cats={cats} />
          <Indicadores ctx={sub} />
        </div>
      </Colapsavel>
      <DetalheNegocios titulo="Negócios do período" rows={[...pendentes, ...entregues]} openEditor={ctx.onOpen} csvNome="negocio_vn_entregas" />
    </div>
  );
}

/** Pendentes que, quando entregues, contarão para o objetivo (VP não conta, como no WIP). */
const contaParaObjetivoPendente = (r: ControlRecord) => contaParaObjetivo({ ...r, status: 'Retail' });
