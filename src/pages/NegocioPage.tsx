import { useMemo, useState, type ReactNode } from 'react';
import { useData } from '@/contexts/DataContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { ajusteRetails, formatDate } from '@/lib/viaturas';
import {
  carteiraPorMes, contaParaObjetivo, isEmCarteira, isEntregue, isHerdado, mesEntrega, mesKey, mesNegocio,
  monthRange, nextMonth, noUniverso, ponte, primeiroMesNegocio,
} from '@/lib/negocio-vn';
import type { ControlRecord } from '@/types/data';

/* ── Negócio VN (protótipo, só administradores) ────────────────────────────────
 * Junta WIP, Produção e Carteira num só tab: a ponte da carteira no topo e três
 * modos, cada um com o seu eixo temporal explícito. Não substitui os tabs atuais:
 * serve para validar a ideia antes da fusão. Regras em lib/negocio-vn.
 * ──────────────────────────────────────────────────────────────────────────── */

type Modo = 'entregas' | 'entradas' | 'carteira';

const COR = { retail: '#16A34A', matricula: '#8B5CF6', carteira: '#F59E0B', entrada: '#1C69D4', herdado: '#94A3B8' };
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const nomeMes = (k: string, comAno = false) => {
  const [y, m] = k.split('/');
  if (!m) return k;
  return `${MESES[Number(m) - 1]}${comAno ? ` ${y.slice(2)}` : ''}`;
};
const ESTADO: Record<string, { label: string; cor: string }> = {
  Retail: { label: 'Retail', cor: COR.retail },
  Matricula: { label: 'Matrícula', cor: COR.matricula },
  Carteira: { label: 'Carteira', cor: COR.carteira },
};
const EIXO: Record<Modo, string> = {
  entregas: 'Eixo: mês de entrega. Retails do período e o que ainda está previsto entregar nesse mês.',
  entradas: 'Eixo: data de negócio. O que entrou em carteira no período (herdados excluídos).',
  carteira: 'Eixo: hoje. Fotografia da carteira atual, distribuída pelo mês de entrega; o período não se aplica.',
};

function Card({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className}`}>
      {title && <h2 className="text-sm font-semibold mb-3">{title}</h2>}
      {children}
    </section>
  );
}

function Kpi({ label, value, color }: { label: string; value: ReactNode; color?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <div className="text-2xl font-bold tabular-nums leading-none" style={color ? { color } : undefined}>{value}</div>
      <div className="text-[11px] font-medium text-muted-foreground mt-1">{label}</div>
    </div>
  );
}

function Legenda({ items }: { items: [string, string][] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-[11px] text-muted-foreground">
      {items.map(([l, c]) => <span key={l} className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: c }} />{l}</span>)}
    </div>
  );
}

/** Barras horizontais empilhadas (uma por linha). */
function Barras({ rows, series }: { rows: { name: string; values: number[] }[]; series: { label: string; cor: string }[] }) {
  const max = Math.max(1, ...rows.map(r => r.values.reduce((a, b) => a + b, 0)));
  return (
    <>
      <div className="space-y-1.5">
        {rows.map(r => {
          const total = r.values.reduce((a, b) => a + b, 0);
          return (
            <div key={r.name} className="flex items-center gap-2 text-xs">
              <span className="w-16 truncate flex-shrink-0">{r.name}</span>
              <div className="flex-1 min-w-0 h-3.5">
                <div className="flex h-full rounded-sm overflow-hidden" style={{ width: `${(total / max) * 100}%` }}>
                  {r.values.map((v, i) => v > 0 && <div key={i} title={`${series[i].label}: ${v}`} style={{ flex: v, background: series[i].cor }} />)}
                </div>
              </div>
              <span className="w-7 text-right font-semibold tabular-nums flex-shrink-0">{total}</span>
            </div>
          );
        })}
      </div>
      {series.length > 1 && <Legenda items={series.map(s => [s.label, s.cor])} />}
    </>
  );
}

function agrupar(list: ControlRecord[], key: (r: ControlRecord) => string, serie: (r: ControlRecord) => number, n: number) {
  const map: Record<string, number[]> = {};
  list.forEach(r => {
    const k = key(r) || '—';
    map[k] ??= Array(n).fill(0);
    map[k][serie(r)]++;
  });
  return Object.entries(map)
    .map(([name, values]) => ({ name, values }))
    .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0));
}

function Meta({ nome, atual, previsao, objetivo }: { nome: string; atual: number; previsao: number; objetivo: number }) {
  if (!objetivo) return <p className="text-xs text-muted-foreground mb-3">{nome}: sem objetivo definido.</p>;
  const pct = (atual / objetivo) * 100;
  const prev = (previsao / objetivo) * 100;
  return (
    <div className="mb-4">
      <div className="flex justify-between text-xs mb-1">
        <span>{nome}</span>
        <b className="tabular-nums">{atual} / {objetivo} · {Math.round(pct)}%</b>
      </div>
      <div className="relative h-3 rounded-sm bg-muted">
        <div className="absolute inset-y-0 left-0 rounded-sm opacity-30" style={{ width: `${Math.min(100, prev)}%`, background: COR.carteira }} />
        <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${Math.min(100, pct)}%`, background: pct >= 100 ? COR.retail : COR.entrada }} />
      </div>
      <p className="text-[11px] text-muted-foreground mt-1">Previsão {previsao} ({Math.round(prev)}%) · faltam {Math.max(0, objetivo - atual)}</p>
    </div>
  );
}

function Tabela({ rows, onOpen }: { rows: ControlRecord[]; onOpen: (r: ControlRecord) => void }) {
  return (
    <div className="overflow-auto max-h-[45vh]">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_hsl(var(--border))]">
          <tr className="text-[10px] text-muted-foreground">
            {['Resp', 'Estado', 'Tipo', 'Modelo', 'Cliente', 'FIN', 'BEV', 'Negócio', 'Entrega'].map(h =>
              <th key={h} className="h-9 px-3 text-left font-medium whitespace-nowrap bg-card">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const st = ESTADO[r.status] ?? { label: r.status, cor: COR.herdado };
            return (
              <tr key={r.id ?? i} onClick={() => onOpen(r)} title="Clicar para editar"
                className="text-[11px] border-b border-border hover:bg-muted/50 cursor-pointer">
                <td className="px-3 py-1 font-medium whitespace-nowrap">{r.resp}</td>
                <td className="px-3 py-1 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full" style={{ background: st.cor }} />{st.label}</span>
                  {isHerdado(r) && <span className="ml-1.5 rounded bg-muted px-1.5 py-px text-[9px] font-semibold text-muted-foreground">herdado</span>}
                </td>
                <td className="px-3 py-1">{r.type}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.model}</td>
                <td className="px-3 py-1 max-w-[140px] truncate">{r.cliente}</td>
                <td className="px-3 py-1">{r.fin || '—'}</td>
                <td className="px-3 py-1">{r.bev === 1 ? '✓' : ''}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.neg ? formatDate(r.neg) : 'herdado'}</td>
                <td className="px-3 py-1 whitespace-nowrap">{nomeMes(mesEntrega(r), true)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function NegocioPage() {
  const { data } = useData();
  const { openEditor } = useRecordEditor();
  const records = useMemo(() => (data?.control ?? []).filter(noUniverso), [data]);
  const hoje = mesKey(new Date());
  const inicio = useMemo(() => primeiroMesNegocio(records) ?? hoje, [records, hoje]);
  const meses = useMemo(() => monthRange(inicio, hoje), [inicio, hoje]);

  const [periodo, setPeriodo] = useState<string[]>([hoje]);
  const [modo, setModo] = useState<Modo>('entregas');
  const set = useMemo(() => new Set(periodo), [periodo]);
  const abrir = (r: ControlRecord) => r.id && openEditor(r.id);

  const p = useMemo(() => ponte(records, periodo), [records, periodo]);
  const evolucao = useMemo(() => meses.map(m => ({ m, ...ponte(records, [m]) })), [records, meses]);

  if (!data) {
    return <div className="flex h-96 items-center justify-center text-muted-foreground">Sem dados carregados</div>;
  }

  const labelPeriodo = periodo.length > 1 ? `${nomeMes(periodo[0])}–${nomeMes(periodo[periodo.length - 1])}` : nomeMes(periodo[0], true);
  const maxFim = Math.max(1, ...evolucao.map(e => e.fim));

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

      {/* Evolução */}
      <Card title={<>Evolução da carteira <span className="font-normal text-muted-foreground">· de {evolucao[0]?.inicio ?? 0} para {evolucao[evolucao.length - 1]?.fim ?? 0} desde {nomeMes(inicio, true)}</span></>}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1.5 pr-2 text-left font-medium">Mês</th>
                <th className="px-2 text-right font-medium whitespace-nowrap">Início</th>
                <th className="px-2 text-right font-medium whitespace-nowrap">+ Entradas</th>
                <th className="px-2 text-right font-medium whitespace-nowrap">− Entregas</th>
                <th className="px-2 text-right font-medium whitespace-nowrap">das quais herdadas</th>
                <th className="px-2 text-right font-medium whitespace-nowrap">Fim</th>
                <th className="hidden md:table-cell w-2/5" />
              </tr>
            </thead>
            <tbody>
              {evolucao.map(e => (
                <tr key={e.m} className={`border-t border-border ${set.has(e.m) && modo !== 'carteira' ? 'font-semibold' : ''}`}>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{nomeMes(e.m, true)}{e.m === hoje ? ' (até hoje)' : ''}</td>
                  <td className="px-2 text-right tabular-nums">{e.inicio}</td>
                  <td className="px-2 text-right tabular-nums">{e.entradas}</td>
                  <td className="px-2 text-right tabular-nums">{e.entregas}</td>
                  <td className="px-2 text-right tabular-nums text-muted-foreground">{e.entregasHerdadas}</td>
                  <td className="px-2 text-right tabular-nums">{e.fim}</td>
                  <td className="hidden md:table-cell pl-3"><div className="h-2 rounded-sm" style={{ width: `${(e.fim / maxFim) * 100}%`, background: COR.carteira, opacity: 0.8 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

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
          {EIXO[modo]}
        </p>
      </div>

      {modo === 'entregas' && <Entregas records={records} set={set} hoje={hoje} objetivos={data.objetivosTotal} onOpen={abrir} />}
      {modo === 'entradas' && <Entradas records={records} set={set} onOpen={abrir} />}
      {modo === 'carteira' && <Carteira records={records} hoje={hoje} onOpen={abrir} />}
    </div>
  );
}

function Entregas({ records, set, hoje, objetivos, onOpen }: {
  records: ControlRecord[]; set: Set<string>; hoje: string;
  objetivos: { mes: string; orcado: number; range2: number }[]; onOpen: (r: ControlRecord) => void;
}) {
  const entregues = records.filter(r => isEntregue(r) && set.has(mesEntrega(r)));
  const pendentes = records.filter(r => isEmCarteira(r) && set.has(mesEntrega(r)));
  const retailsObj = entregues.filter(contaParaObjetivo).length + ajusteRetails(set);
  const previsao = retailsObj + pendentes.filter(contaParaObjetivoPendente).length;
  const obj = objetivos.filter(o => set.has(o.mes));
  const bmw = obj.reduce((s, o) => s + o.range2, 0);
  const gsc = obj.reduce((s, o) => s + o.orcado, 0);
  const porResp = agrupar([...entregues, ...pendentes], r => r.resp,
    r => (isEntregue(r) ? 0 : r.status === 'Matricula' ? 1 : 2), 3);
  const emMat = pendentes.filter(r => r.status === 'Matricula').length;

  return (
    <div className="space-y-4">
      {pendentes.length > 0 && set.has(hoje) && (
        <div className="rounded-lg bg-muted px-3 py-2 text-xs">
          <b>{pendentes.length} viaturas ainda por entregar em {nomeMes(hoje)}</b>: {emMat} em matrícula e {pendentes.length - emMat} em carteira.
          {' '}Destas, {pendentes.filter(isHerdado).length} são herdadas.
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label={`Retails para objetivo${ajusteRetails(set) ? ` (ajuste ${ajusteRetails(set)})` : ''}`} value={retailsObj} color={COR.retail} />
        <Kpi label="Por entregar no período" value={pendentes.length} color={COR.carteira} />
        <Kpi label="Previsão" value={previsao} />
        <Kpi label="Entregas de herdados" value={entregues.filter(isHerdado).length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Realização vs objetivo">
          <Meta nome="Objetivo BMW" atual={retailsObj} previsao={previsao} objetivo={bmw} />
          <Meta nome="Orçamento GSC" atual={retailsObj} previsao={previsao} objetivo={gsc} />
        </Card>
        <Card title="Por vendedor">
          <Barras rows={porResp} series={[{ label: 'Entregue', cor: COR.retail }, { label: 'Matrícula', cor: COR.matricula }, { label: 'Carteira', cor: COR.carteira }]} />
        </Card>
      </div>
      <Card title={<>Negócios do período <span className="font-normal text-muted-foreground">· {entregues.length + pendentes.length}</span></>}>
        <Tabela rows={[...pendentes, ...entregues]} onOpen={onOpen} />
      </Card>
    </div>
  );
}

/** Pendentes que, quando entregues, contarão para o objetivo (VP não conta, como no WIP). */
const contaParaObjetivoPendente = (r: ControlRecord) => contaParaObjetivo({ ...r, status: 'Retail' });

function Entradas({ records, set, onOpen }: { records: ControlRecord[]; set: Set<string>; onOpen: (r: ControlRecord) => void }) {
  const ent = records.filter(r => set.has(mesNegocio(r) ?? ''));
  const herdados = records.filter(isHerdado).length;
  const emCarteira = ent.filter(isEmCarteira);
  const bev = ent.filter(r => r.bev === 1).length;
  const porResp = agrupar(ent, r => r.resp, r => (isEntregue(r) ? 0 : 1), 2);
  const porModelo = agrupar(ent, r => r.model, () => 0, 1).slice(0, 12);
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
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Por vendedor">
          <Barras rows={porResp} series={[{ label: 'Já entregue', cor: COR.retail }, { label: 'Em carteira', cor: COR.entrada }]} />
        </Card>
        <Card title="Por modelo">
          <Barras rows={porModelo} series={[{ label: 'Entradas', cor: COR.entrada }]} />
        </Card>
      </div>
      <Card title={<>Negócios fechados no período <span className="font-normal text-muted-foreground">· {ent.length}</span></>}>
        <Tabela rows={[...ent].sort((a, b) => (b.neg?.getTime() ?? 0) - (a.neg?.getTime() ?? 0))} onOpen={onOpen} />
      </Card>
    </div>
  );
}

function Carteira({ records, hoje, onOpen }: { records: ControlRecord[]; hoje: string; onOpen: (r: ControlRecord) => void }) {
  const cart = records.filter(isEmCarteira);
  const herdados = cart.filter(isHerdado);
  const atrasados = cart.filter(r => { const m = mesEntrega(r); return /^\d{4}\/\d{2}$/.test(m) && m < hoje; });
  const proximos = cart.filter(r => [hoje, nextMonth(hoje)].includes(mesEntrega(r))).length;
  const porMes = carteiraPorMes(records);
  const maxMes = Math.max(1, ...porMes.map(m => m.carteira + m.matricula + m.herdados));
  const porResp = agrupar(cart, r => r.resp, r => (isHerdado(r) ? 2 : r.status === 'Matricula' ? 1 : 0), 3);
  const series = [{ label: 'Carteira', cor: COR.carteira }, { label: 'Matrícula', cor: COR.matricula }, { label: 'Herdado', cor: COR.herdado }];
  const mesesHerdados = herdados.map(mesEntrega).sort();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Em carteira hoje" value={cart.length} color={COR.carteira} />
        <Kpi label={`Entrega em ${nomeMes(hoje)} e ${nomeMes(nextMonth(hoje))}`} value={proximos} />
        <Kpi label="Atrasados (mês de entrega já passou)" value={atrasados.length} color={atrasados.length ? '#DC2626' : undefined} />
        <Kpi label="Herdados" value={herdados.length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Carteira por mês de entrega">
          <div className="overflow-x-auto">
            <div className="flex h-44 items-end gap-1.5 pt-4" style={{ minWidth: porMes.length * 44 }}>
              {porMes.map(m => {
                const t = m.carteira + m.matricula + m.herdados;
                return (
                  <div key={m.mes} className="flex flex-1 flex-col items-center justify-end gap-1 h-full text-[11px]">
                    <span className="font-bold tabular-nums">{t}</span>
                    <div className="flex w-full max-w-[40px] flex-col-reverse overflow-hidden rounded-t-sm" style={{ height: `${(t / maxMes) * 120}px` }}>
                      {m.carteira > 0 && <div style={{ flex: m.carteira, background: COR.carteira }} />}
                      {m.matricula > 0 && <div style={{ flex: m.matricula, background: COR.matricula }} />}
                      {m.herdados > 0 && <div style={{ flex: m.herdados, background: COR.herdado }} />}
                    </div>
                    <span className={m.mes === hoje ? 'font-bold' : 'text-muted-foreground'}>{nomeMes(m.mes, m.mes.slice(0, 4) !== hoje.slice(0, 4))}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <Legenda items={series.map(s => [s.label, s.cor])} />
          {herdados.length > 0 && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Os {herdados.length} herdados têm entrega prevista entre {nomeMes(mesesHerdados[0], true)} e {nomeMes(mesesHerdados[mesesHerdados.length - 1], true)}.
            </p>
          )}
        </Card>
        <Card title="Por vendedor">
          <Barras rows={porResp} series={series} />
        </Card>
      </div>
      {atrasados.length > 0 && (
        <Card title={<>Atrasados <span className="font-normal text-muted-foreground">· {atrasados.length}</span></>}>
          <Tabela rows={atrasados} onOpen={onOpen} />
        </Card>
      )}
      <Card title={<>Toda a carteira <span className="font-normal text-muted-foreground">· ordenada por entrega</span></>}>
        <Tabela rows={[...cart].sort((a, b) => mesEntrega(a).localeCompare(mesEntrega(b)))} onOpen={onOpen} />
      </Card>
    </div>
  );
}
