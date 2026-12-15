import { useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { DetalheNegocios } from '@/components/wip/DetalheNegocios';
import { RealizacaoCard } from '@/components/wip/RealizacaoObjetivo';
import { calcRealizacao } from '@/lib/realizacao';
import { ajusteRetails } from '@/lib/viaturas';
import {
  carteiraPorMes, contaParaObjetivo, isEmCarteira, isEntregue, isHerdado, mesEntrega, mesKey, mesNegocio,
  monthRange, nextMonth, noUniverso, ponte, primeiroMesNegocio,
} from '@/lib/negocio-vn';
import type { ControlRecord } from '@/types/data';

/* ── Negócio VN (protótipo, só administradores) ────────────────────────────────
 * Junta WIP, Produção e Carteira num só tab: a ponte da carteira no topo e três
 * modos, cada um com o seu eixo temporal explícito. Não substitui os tabs atuais:
 * serve para validar a ideia antes da fusão. Regras em lib/negocio-vn.
 *
 * Filtro cruzado: clicar num gráfico (vendedor, estado na legenda, modelo,
 * pagamento, mês de entrega) filtra a página toda — ponte, KPIs, os outros
 * gráficos e a tabela. Cada gráfico ignora o seu próprio filtro para manter as
 * barras todas visíveis, esbatendo as não selecionadas. Os gauges de realização
 * são os da WIP VN: total do período, não respondem aos filtros.
 * ──────────────────────────────────────────────────────────────────────────── */

type Modo = 'entregas' | 'entradas' | 'carteira';
/** Categoria única de cada negócio, usada nas séries de todos os gráficos. */
type Cat = 'entregue' | 'matricula' | 'carteira' | 'herdado';

const COR = { entregue: '#16A34A', matricula: '#8B5CF6', carteira: '#F59E0B', herdado: '#94A3B8', entrada: '#1C69D4' };
const CAT_LABEL: Record<Cat, string> = { entregue: 'Entregue', matricula: 'Matrícula', carteira: 'Carteira', herdado: 'Herdado' };
const categoria = (r: ControlRecord): Cat =>
  isEntregue(r) ? 'entregue' : isHerdado(r) ? 'herdado' : r.status === 'Matricula' ? 'matricula' : 'carteira';
const CATS_MODO: Record<Modo, Cat[]> = {
  entregas: ['entregue', 'matricula', 'carteira', 'herdado'],
  entradas: ['entregue', 'matricula', 'carteira'],
  carteira: ['carteira', 'matricula', 'herdado'],
};

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const nomeMes = (k: string, comAno = false) => {
  const [y, m] = k.split('/');
  if (!m) return k;
  return `${MESES[Number(m) - 1]}${comAno ? ` ${y.slice(2)}` : ''}`;
};
const EIXO: Record<Modo, string> = {
  entregas: 'Eixo: mês de entrega. Retails do período e o que ainda está previsto entregar nesse mês.',
  entradas: 'Eixo: data de negócio. O que entrou em carteira no período (herdados excluídos).',
  carteira: 'Eixo: hoje. Fotografia da carteira atual, distribuída pelo mês de entrega; o período não se aplica.',
};

/* ── Filtros cruzados ─────────────────────────────────────────────────────── */

interface Filtros { resp: Set<string>; cat: Set<Cat>; model: Set<string>; fin: Set<string>; mes: Set<string> }
type Dim = keyof Filtros;
const VAZIO: Filtros = { resp: new Set(), cat: new Set(), model: new Set(), fin: new Set(), mes: new Set() };
const valor: Record<Dim, (r: ControlRecord) => string> = {
  resp: r => r.resp || '—',
  cat: categoria,
  model: r => r.model || '—',
  fin: r => (r.fin || '').trim() || 'N/A',
  mes: r => mesEntrega(r) || '—',
};
const DIM_LABEL: Record<Dim, string> = { resp: 'Vendedor', cat: 'Estado', model: 'Modelo', fin: 'Pagamento', mes: 'Entrega' };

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
      map[k] ??= { entregue: 0, matricula: 0, carteira: 0, herdado: 0 };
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

/* ── Página ───────────────────────────────────────────────────────────────── */

export default function NegocioPage() {
  const { data } = useData();
  const { openEditor } = useRecordEditor();
  const records = useMemo(() => (data?.control ?? []).filter(noUniverso), [data]);
  const hoje = mesKey(new Date());
  const inicio = useMemo(() => primeiroMesNegocio(records) ?? hoje, [records, hoje]);
  const meses = useMemo(() => monthRange(inicio, hoje), [inicio, hoje]);

  const [periodo, setPeriodo] = useState<string[]>([hoje]);
  const [modo, setModo] = useState<Modo>('entregas');
  const [f, setF] = useState<Filtros>(VAZIO);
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
  const ctx: Ctx = { f, toggle, definir, por: excl => aplicar(records, f, excl), onOpen: id => openEditor(id) };

  const filtrados = useMemo(() => aplicar(records, f), [records, f]);
  const p = useMemo(() => ponte(filtrados, periodo), [filtrados, periodo]);
  const ativos = (Object.keys(f) as Dim[]).filter(d => f[d].size > 0);

  if (!data) {
    return <div className="flex h-96 items-center justify-center text-muted-foreground">Sem dados carregados</div>;
  }

  const labelPeriodo = periodo.length > 1 ? `${nomeMes(periodo[0])}–${nomeMes(periodo[periodo.length - 1])}` : nomeMes(periodo[0], true);
  const fmtValor = (d: Dim, v: string) => (d === 'cat' ? CAT_LABEL[v as Cat] : d === 'mes' ? nomeMes(v, true) : v);

  const caixas: { k: string; v: number; sinal?: string; h: string; modo?: Modo }[] = [
    { k: 'Carteira no início', v: p.inicio, h: `1.º dia de ${nomeMes(periodo[0])}` },
    { k: 'Entradas', v: p.entradas, sinal: '+', h: 'negócios fechados', modo: 'entradas' },
    { k: 'Entregas', v: p.entregas, sinal: '−', h: `retails do período${p.entregasHerdadas ? ` (${p.entregasHerdadas} herdado${p.entregasHerdadas > 1 ? 's' : ''})` : ''}`, modo: 'entregas' },
    { k: 'Anulados', v: 0, sinal: '−', h: 'ainda não registados' },
    { k: 'Carteira no fim', v: p.fim, sinal: '=', h: periodo.includes(hoje) ? 'hoje' : `fim de ${nomeMes(periodo[periodo.length - 1])}`, modo: 'carteira' },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        Protótipo visível só a administradores: junta WIP, Produção e Carteira. Os negócios sem data de negócio são tratados como carteira herdada.
      </div>

      {/* Período */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground mr-1">Período</span>
        {meses.map(m => (
          <button key={m} type="button" disabled={modo === 'carteira'} aria-pressed={modo !== 'carteira' && periodo.length === 1 && periodo[0] === m}
            onClick={() => setPeriodo([m])}
            className="h-8 rounded-full border border-border bg-card px-3 text-xs font-medium disabled:opacity-40 aria-pressed:bg-primary aria-pressed:border-primary aria-pressed:text-primary-foreground">
            {nomeMes(m, m.slice(0, 4) !== hoje.slice(0, 4))}
          </button>
        ))}
        {meses.length > 1 && (
          <button type="button" disabled={modo === 'carteira'} aria-pressed={modo !== 'carteira' && periodo.length > 1}
            onClick={() => setPeriodo(meses)}
            className="h-8 rounded-full border border-border bg-card px-3 text-xs font-medium disabled:opacity-40 aria-pressed:bg-primary aria-pressed:border-primary aria-pressed:text-primary-foreground">
            Acumulado
          </button>
        )}
      </div>

      {/* Filtros ativos (vindos dos cliques nos gráficos) */}
      {ativos.length > 0 && (
        <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-2 py-1.5 backdrop-blur">
          <span className="text-xs font-medium text-muted-foreground mr-1">Filtros</span>
          {ativos.map(d => (
            <button key={d} type="button" onClick={() => limpar(d)} aria-label={`Limpar filtro ${DIM_LABEL[d]}`}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90">
              {DIM_LABEL[d]}: {[...(f[d] as Set<string>)].map(v => fmtValor(d, v)).join(', ')}<X className="h-3 w-3" />
            </button>
          ))}
          <button type="button" onClick={() => limpar()} className="ml-auto text-[11px] font-medium text-primary hover:underline">Limpar tudo</button>
        </div>
      )}

      {/* Ponte */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-sm">
        {caixas.map((c, i) => {
          const ativo = c.modo === modo;
          const conteudo = (
            <>
              <div className="text-xs font-medium text-muted-foreground">{c.k}</div>
              <div className="text-3xl font-bold tabular-nums leading-tight">
                {c.sinal && <span className="mr-0.5 font-medium text-muted-foreground">{c.sinal}</span>}{c.v}
              </div>
              <div className="text-[11px] text-muted-foreground">{c.h}</div>
            </>
          );
          const cls = `p-4 text-left ${i === caixas.length - 1 ? 'col-span-2 md:col-span-1' : ''} ${ativo ? 'bg-muted shadow-[inset_0_-3px_0_0_hsl(var(--primary))]' : 'bg-card'}`;
          return c.modo
            ? <button key={c.k} type="button" onClick={() => setModo(c.modo!)} className={`${cls} hover:bg-muted`}>{conteudo}</button>
            : <div key={c.k} className={cls}>{conteudo}</div>;
        })}
      </div>

      {/* Modos */}
      <div>
        <div role="tablist" className="flex border-b border-border overflow-x-auto">
          {(['entregas', 'entradas', 'carteira'] as Modo[]).map(m => (
            <button key={m} role="tab" type="button" aria-selected={modo === m} onClick={() => setModo(m)}
              className={`px-4 py-2.5 text-sm font-semibold capitalize border-b-[3px] -mb-px whitespace-nowrap ${modo === m ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
              {m}
            </button>
          ))}
        </div>
        <p className="py-2.5 text-xs text-muted-foreground">
          <span className="mr-2 rounded-full bg-muted px-2 py-0.5 font-semibold text-foreground">{modo === 'carteira' ? 'Hoje' : labelPeriodo}</span>
          {EIXO[modo]} Clicar num gráfico filtra a página toda (Ctrl/Cmd para juntar vários).
        </p>
      </div>

      {modo === 'entregas' && <Entregas ctx={ctx} set={set} hoje={hoje} control={data.control} objetivos={data.objetivosTotal} />}
      {modo === 'entradas' && <Entradas ctx={ctx} set={set} />}
      {modo === 'carteira' && <Carteira ctx={ctx} hoje={hoje} />}
    </div>
  );
}

/** Gráficos comuns aos três modos: modelo e método de pagamento. */
function ModeloPagamento({ ctx, cats, filtro }: { ctx: Ctx; cats: Cat[]; filtro: (r: ControlRecord) => boolean }) {
  const sub: Ctx = { ...ctx, por: excl => ctx.por(excl).filter(filtro) };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Por modelo" action={dica}>
        <div className="max-h-64 overflow-y-auto pr-1"><Barras dim="model" ctx={sub} cats={cats} /></div>
      </Card>
      <Card title="Método de pagamento" action={dica}>
        <Barras dim="fin" ctx={sub} cats={cats} />
      </Card>
    </div>
  );
}

function Entregas({ ctx, set, hoje, control, objetivos }: {
  ctx: Ctx; set: Set<string>; hoje: string; control: ControlRecord[];
  objetivos: { mes: string; orcado: number; range2: number }[];
}) {
  const noPeriodo = (r: ControlRecord) => set.has(mesEntrega(r)) && (isEntregue(r) || isEmCarteira(r));
  const list = ctx.por().filter(noPeriodo);
  const entregues = list.filter(isEntregue);
  const pendentes = list.filter(isEmCarteira);
  const retailsObj = entregues.filter(contaParaObjetivo).length + ajusteRetails(set);
  const previsao = retailsObj + pendentes.filter(contaParaObjetivoPendente).length;
  const emMat = pendentes.filter(r => r.status === 'Matricula').length;
  const realizacao = useMemo(() => calcRealizacao(control, objetivos, set), [control, objetivos, set]);
  const temFiltros = (Object.keys(ctx.f) as Dim[]).some(d => ctx.f[d].size > 0);
  const cats = CATS_MODO.entregas;
  const sub: Ctx = { ...ctx, por: excl => ctx.por(excl).filter(noPeriodo) };
  const pendentesAtivo = ctx.f.cat.size > 0 && !ctx.f.cat.has('entregue');

  return (
    <div className="space-y-4">
      {pendentes.length > 0 && set.has(hoje) && (
        <div className="rounded-lg bg-muted px-3 py-2 text-xs">
          <b>{pendentes.length} viaturas ainda por entregar em {nomeMes(hoje)}</b>: {emMat} em matrícula e {pendentes.length - emMat} em carteira.
          {' '}Destas, {pendentes.filter(isHerdado).length} são herdadas.
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label={`Retails para objetivo${ajusteRetails(set) ? ` (ajuste ${ajusteRetails(set)})` : ''}`} value={retailsObj} color={COR.entregue}
          active={ctx.f.cat.size === 1 && ctx.f.cat.has('entregue')} onClick={() => ctx.toggle('cat', 'entregue')} />
        <Kpi label="Por entregar no período" value={pendentes.length} color={COR.carteira} active={pendentesAtivo}
          onClick={() => ctx.definir('cat', pendentesAtivo ? [] : ['matricula', 'carteira', 'herdado'])} />
        <Kpi label="Previsão" value={previsao} />
        <Kpi label="Entregas de herdados" value={entregues.filter(isHerdado).length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <RealizacaoCard realization={realizacao}
          nota={temFiltros ? 'Total VN do período, como na WIP: os objetivos não são por vendedor nem modelo, por isso os gauges não respondem aos filtros.' : undefined} />
        <Card title="Por vendedor" action={dica}>
          <Barras dim="resp" ctx={sub} cats={cats} />
          <LegendaCat cats={cats} ctx={ctx} />
        </Card>
      </div>
      <ModeloPagamento ctx={ctx} cats={cats} filtro={noPeriodo} />
      <DetalheNegocios titulo="Negócios do período" rows={[...pendentes, ...entregues]} openEditor={ctx.onOpen}
        badge={herdadoBadge} csvNome="negocio_vn_entregas" />
    </div>
  );
}

const herdadoBadge = (r: ControlRecord) =>
  isHerdado(r) ? <span className="ml-1.5 rounded bg-muted px-1.5 py-px text-[9px] font-semibold text-muted-foreground">herdado</span> : null;

/** Pendentes que, quando entregues, contarão para o objetivo (VP não conta, como no WIP). */
const contaParaObjetivoPendente = (r: ControlRecord) => contaParaObjetivo({ ...r, status: 'Retail' });

function Entradas({ ctx, set }: { ctx: Ctx; set: Set<string> }) {
  const noPeriodo = (r: ControlRecord) => set.has(mesNegocio(r) ?? '');
  const ent = ctx.por().filter(noPeriodo);
  const herdados = ctx.por().filter(isHerdado).length;
  const emCarteira = ent.filter(isEmCarteira);
  const bev = ent.filter(r => r.bev === 1).length;
  const cats = CATS_MODO.entradas;
  const sub: Ctx = { ...ctx, por: excl => ctx.por(excl).filter(noPeriodo) };
  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-muted px-3 py-2 text-xs">
        Os <b>{herdados} negócios herdados</b> não contam aqui: não têm data de negócio e entram na ponte como carteira inicial.
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Entradas" value={ent.length} color={COR.entrada} />
        <Kpi label="Ainda em carteira" value={emCarteira.length} />
        <Kpi label="Já entregues" value={ent.length - emCarteira.length} />
        <Kpi label="BEV" value={`${ent.length ? Math.round((bev / ent.length) * 100) : 0}%`} />
      </div>
      <Card title="Por vendedor" action={dica}>
        <Barras dim="resp" ctx={sub} cats={cats} />
        <LegendaCat cats={cats} ctx={ctx} />
      </Card>
      <ModeloPagamento ctx={ctx} cats={cats} filtro={noPeriodo} />
      <DetalheNegocios titulo="Negócios fechados no período" rows={ent} openEditor={ctx.onOpen}
        badge={herdadoBadge} defaultSort="neg" csvNome="negocio_vn_entradas" />
    </div>
  );
}

function Carteira({ ctx, hoje }: { ctx: Ctx; hoje: string }) {
  const cart = ctx.por().filter(isEmCarteira);
  const herdados = cart.filter(isHerdado);
  const atrasados = cart.filter(r => { const m = mesEntrega(r); return /^\d{4}\/\d{2}$/.test(m) && m < hoje; });
  const proximos = cart.filter(r => [hoje, nextMonth(hoje)].includes(mesEntrega(r))).length;
  const porMes = carteiraPorMes(ctx.por('mes'));
  const maxMes = Math.max(1, ...porMes.map(m => m.carteira + m.matricula + m.herdados));
  const cats = CATS_MODO.carteira;
  const sub: Ctx = { ...ctx, por: excl => ctx.por(excl).filter(isEmCarteira) };
  const mesesHerdados = herdados.map(mesEntrega).sort();
  const selMes = ctx.f.mes;
  const selCat = ctx.f.cat;
  const op = (c: Cat) => (selCat.size > 0 && !selCat.has(c) ? 0.25 : 1);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Em carteira hoje" value={cart.length} color={COR.carteira} />
        <Kpi label={`Entrega em ${nomeMes(hoje)} e ${nomeMes(nextMonth(hoje))}`} value={proximos} />
        <Kpi label="Atrasados (mês de entrega já passou)" value={atrasados.length} color={atrasados.length ? '#DC2626' : undefined} />
        <Kpi label="Herdados" value={herdados.length} active={selCat.size === 1 && selCat.has('herdado')} onClick={() => ctx.toggle('cat', 'herdado')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Carteira por mês de entrega" action={dica}>
          <div className="overflow-x-auto">
            <div className="flex h-44 items-end gap-1.5 pt-4" style={{ minWidth: porMes.length * 44 }}>
              {porMes.map(m => {
                const t = m.carteira + m.matricula + m.herdados;
                const ativo = selMes.has(m.mes);
                return (
                  <button key={m.mes} type="button" onClick={e => ctx.toggle('mes', m.mes, e.ctrlKey || e.metaKey)} aria-pressed={ativo}
                    title={`Filtrar entregas de ${nomeMes(m.mes, true)}`}
                    className="flex flex-1 flex-col items-center justify-end gap-1 h-full text-[11px] rounded hover:bg-muted/60"
                    style={{ opacity: selMes.size > 0 && !ativo ? 0.35 : 1 }}>
                    <span className="font-bold tabular-nums">{t}</span>
                    <span className="flex w-full max-w-[40px] flex-col-reverse overflow-hidden rounded-t-sm" style={{ height: `${(t / maxMes) * 120}px` }}>
                      {m.carteira > 0 && <span style={{ flex: m.carteira, background: COR.carteira, opacity: op('carteira') }} />}
                      {m.matricula > 0 && <span style={{ flex: m.matricula, background: COR.matricula, opacity: op('matricula') }} />}
                      {m.herdados > 0 && <span style={{ flex: m.herdados, background: COR.herdado, opacity: op('herdado') }} />}
                    </span>
                    <span className={m.mes === hoje || ativo ? 'font-bold' : 'text-muted-foreground'}>{nomeMes(m.mes, m.mes.slice(0, 4) !== hoje.slice(0, 4))}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <LegendaCat cats={cats} ctx={ctx} />
          {herdados.length > 0 && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Os {herdados.length} herdados têm entrega prevista entre {nomeMes(mesesHerdados[0], true)} e {nomeMes(mesesHerdados[mesesHerdados.length - 1], true)}.
            </p>
          )}
        </Card>
        <Card title="Por vendedor" action={dica}>
          <Barras dim="resp" ctx={sub} cats={cats} />
          <LegendaCat cats={cats} ctx={ctx} />
        </Card>
      </div>
      <ModeloPagamento ctx={ctx} cats={cats} filtro={isEmCarteira} />
      {atrasados.length > 0 && (
        <DetalheNegocios titulo="Atrasados" rows={atrasados} openEditor={ctx.onOpen} badge={herdadoBadge}
          defaultSort="neg" csvNome="negocio_vn_atrasados" maxH="max-h-[40vh]" />
      )}
      <DetalheNegocios titulo="Toda a carteira" rows={cart} openEditor={ctx.onOpen} badge={herdadoBadge}
        defaultSort="neg" csvNome="negocio_vn_carteira" />
    </div>
  );
}
