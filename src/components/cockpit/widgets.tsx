import { useState, type FormEvent } from 'react';
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, Check, Columns3, Link2, Minus, Plus, Trash2 } from 'lucide-react';
import { TooltipPizza } from '@/components/charts/TooltipPizza';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  COLUNAS, MIX, OBJETIVO_EQUIPA, RETAILS_12M, RETAILS_MES, diaIso, ordenarTarefas,
  type ColunaId, type EstadoCockpit, type NegocioDemo, type WidgetId,
} from '@/lib/cockpit';

export interface CtxCockpit {
  e: EstadoCockpit;
  mudar: (fn: (e: EstadoCockpit) => EstadoCockpit) => void;
  negocios: NegocioDemo[];
  hoje: Date;
  /** Negócio escolhido na tabela: filtra tarefas e notas, e as novas ficam-lhe ligadas. */
  foco: string | null;
  setFoco: (id: string | null) => void;
  /** Apaga com possibilidade de anular. */
  apagar: (tipo: 'tarefas' | 'notas', id: string) => void;
}

const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const curta = (d: Date) => d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
const campo = 'h-9 min-w-0 rounded-md border border-border bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const botaoIcone = 'grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function Ligacao({ id, ctx }: { id: string | null; ctx: CtxCockpit }) {
  const n = ctx.negocios.find(x => x.id === id);
  if (!n) return null;
  return (
    <button type="button" onClick={() => ctx.setFoco(ctx.foco === n.id ? null : n.id)} title="Ver só o que é deste cliente"
      className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-foreground hover:bg-primary/20">
      <Link2 className="h-3 w-3 text-primary" />{n.cliente}
    </button>
  );
}

function Meta({ e, mudar }: CtxCockpit) {
  const frac = Math.min(1, RETAILS_MES / e.meta);
  const falta = Math.max(0, e.meta - RETAILS_MES);
  const arco = Math.PI * 80;
  const ang = Math.PI * (1 - Math.min(1, OBJETIVO_EQUIPA / e.meta));
  const ponto = (r: number) => `${100 + r * Math.cos(ang)} ${100 - r * Math.sin(ang)}`;
  const passo = (d: number) => mudar(x => ({ ...x, meta: Math.max(1, Math.min(40, x.meta + d)) }));
  return (
    <div className="flex flex-col items-center gap-2">
      <svg viewBox="0 0 200 112" className="w-full max-w-[260px]" role="img" aria-label={`${RETAILS_MES} de ${e.meta} retails este mês`}>
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="hsl(var(--muted))" strokeWidth="14" strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="hsl(var(--primary))" strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${arco * frac} ${arco}`} />
        {OBJETIVO_EQUIPA <= e.meta && <path d={`M${ponto(69)} L${ponto(91)}`} stroke="hsl(var(--foreground))" strokeWidth="2.5" />}
        <text x="100" y="86" textAnchor="middle" fontSize="38" fontWeight="800" fill="hsl(var(--foreground))">{RETAILS_MES}</text>
        <text x="100" y="104" textAnchor="middle" fontSize="11" fill="hsl(var(--muted-foreground))">retails este mês</text>
      </svg>
      <p className="text-sm font-semibold">{falta === 0 ? 'Meta cumprida' : `${falta === 1 ? 'Falta 1' : `Faltam ${falta}`} para a tua meta`}</p>
      <div className="flex items-center gap-1 text-sm">
        <span className="text-muted-foreground">A minha meta</span>
        <button type="button" className={botaoIcone} aria-label="Baixar a meta" onClick={() => passo(-1)}><Minus className="h-4 w-4" /></button>
        <b className="w-6 text-center tabular-nums">{e.meta}</b>
        <button type="button" className={botaoIcone} aria-label="Subir a meta" onClick={() => passo(1)}><Plus className="h-4 w-4" /></button>
      </div>
      <p className="text-xs text-muted-foreground">Objetivo da empresa: {OBJETIVO_EQUIPA}{OBJETIVO_EQUIPA <= e.meta && ' (traço no mostrador)'}</p>
    </div>
  );
}

function Tarefas(ctx: CtxCockpit) {
  const { e, mudar, foco, hoje } = ctx;
  const [texto, setTexto] = useState('');
  const [dia, setDia] = useState('');
  const h = diaIso(hoje);
  const lista = ordenarTarefas(e.tarefas.filter(t => !foco || t.negocio === foco));
  const criar = (ev: FormEvent) => {
    ev.preventDefault();
    if (!texto.trim()) return;
    mudar(x => ({ ...x, tarefas: [...x.tarefas, { id: novoId(), texto: texto.trim(), feita: false, dia: dia || null, negocio: foco }] }));
    setTexto(''); setDia('');
  };
  return (
    <>
      <form onSubmit={criar} className="mb-2 flex flex-wrap gap-2">
        <input value={texto} onChange={ev => setTexto(ev.target.value)} placeholder="Nova tarefa" aria-label="Nova tarefa" className={cn(campo, 'flex-1 basis-[calc(100%-2.75rem)] sm:basis-36')} />
        <input type="date" value={dia} onChange={ev => setDia(ev.target.value)} aria-label="Dia da tarefa" className={cn(campo, 'order-last w-full flex-none dark:[color-scheme:dark] sm:order-none sm:w-[8.75rem]')} />
        <button type="submit" aria-label="Adicionar tarefa" className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" /></button>
      </form>
      {lista.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Sem tarefas{foco ? ' para este cliente' : ''}.</p>}
      <ul className="divide-y divide-border">
        {lista.map(t => {
          const atrasada = !t.feita && !!t.dia && t.dia < h;
          return (
            <li key={t.id} className="flex items-start gap-2 py-2">
              <button type="button" role="checkbox" aria-checked={t.feita} aria-label={t.texto}
                onClick={() => mudar(x => ({ ...x, tarefas: x.tarefas.map(y => y.id === t.id ? { ...y, feita: !y.feita } : y) }))}
                className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border', t.feita ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60 hover:border-primary')}>
                {t.feita && <Check className="h-3.5 w-3.5" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn('break-words text-sm', t.feita && 'text-muted-foreground line-through')}>{t.texto}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  {t.dia && (
                    <span className={cn('inline-flex items-center gap-1', atrasada && 'font-semibold text-destructive')}>
                      {atrasada && <AlertCircle className="h-3 w-3" />}
                      {t.dia === h ? 'Hoje' : curta(new Date(`${t.dia}T12:00:00`))}{atrasada && ' · em atraso'}
                    </span>
                  )}
                  <Ligacao id={t.negocio} ctx={ctx} />
                </div>
              </div>
              <button type="button" className={botaoIcone} aria-label={`Apagar tarefa: ${t.texto}`} onClick={() => ctx.apagar('tarefas', t.id)}><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Notas(ctx: CtxCockpit) {
  const { e, mudar, foco } = ctx;
  const [texto, setTexto] = useState('');
  const lista = e.notas.filter(n => !foco || n.negocio === foco);
  const criar = (ev: FormEvent) => {
    ev.preventDefault();
    if (!texto.trim()) return;
    mudar(x => ({ ...x, notas: [{ id: novoId(), texto: texto.trim(), negocio: foco }, ...x.notas] }));
    setTexto('');
  };
  return (
    <>
      <form onSubmit={criar} className="mb-3 flex gap-2">
        <input value={texto} onChange={ev => setTexto(ev.target.value)} placeholder="Nova nota" aria-label="Nova nota" className={cn(campo, 'flex-1')} />
        <button type="submit" aria-label="Adicionar nota" className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground hover:bg-primary/90"><Plus className="h-4 w-4" /></button>
      </form>
      {lista.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Sem notas{foco ? ' para este cliente' : ''}.</p>}
      <ul className="space-y-2">
        {lista.map(n => (
          <li key={n.id} className="flex items-start gap-2 rounded-lg bg-muted/50 py-2 pl-3 pr-1">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="break-words text-sm">{n.texto}</p>
              <Ligacao id={n.negocio} ctx={ctx} />
            </div>
            <button type="button" className={botaoIcone} aria-label={`Apagar nota: ${n.texto}`} onClick={() => ctx.apagar('notas', n.id)}><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
    </>
  );
}

const valorColuna = (n: NegocioDemo, c: ColunaId) =>
  c === 'entrega' ? (n.entrega ? curta(n.entrega) : '–')
    : c === 'parado' ? `${n.parado} ${n.parado === 1 ? 'dia' : 'dias'}`
      : n[c] || '–';

function Negocios({ e, negocios, foco, setFoco }: CtxCockpit) {
  const cols = (Object.keys(COLUNAS) as ColunaId[]).filter(c => e.colunas.includes(c));
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">Toca num cliente para veres só as tarefas e notas dele.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Cliente</th>
              {cols.map(c => <th key={c} className="whitespace-nowrap px-3 py-2 font-medium">{COLUNAS[c]}</th>)}
            </tr>
          </thead>
          <tbody>
            {negocios.map(n => {
              const abertas = e.tarefas.filter(t => t.negocio === n.id && !t.feita).length;
              return (
                <tr key={n.id} className={cn('border-b border-border last:border-0', foco === n.id ? 'bg-primary/15' : 'hover:bg-muted/50')}>
                  <td className="whitespace-nowrap py-0 pr-3">
                    <button type="button" aria-pressed={foco === n.id} onClick={() => setFoco(foco === n.id ? null : n.id)} className="min-h-10 px-1 text-left font-medium hover:underline">{n.cliente}</button>
                    {abertas > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground" title="Tarefas por fazer">{abertas}<span className="sr-only"> por fazer</span></span>}
                  </td>
                  {cols.map(c => (
                    <td key={c} className={cn('whitespace-nowrap px-3 tabular-nums', c === 'parado' && n.parado > 7 ? 'font-semibold' : 'text-muted-foreground')}>
                      {c === 'parado' && n.parado > 7 && <AlertCircle className="mr-1 inline h-3.5 w-3.5 text-destructive" />}{valorColuna(n, c)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function EscolherColunas({ e, mudar }: CtxCockpit) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Columns3 className="h-3.5 w-3.5" />Colunas</button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-48 p-2">
        {(Object.keys(COLUNAS) as ColunaId[]).map(c => (
          <label key={c} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm hover:bg-muted">
            <input type="checkbox" className="accent-primary" checked={e.colunas.includes(c)}
              onChange={() => mudar(x => ({ ...x, colunas: x.colunas.includes(c) ? x.colunas.filter(y => y !== c) : [...x.colunas, c] }))} />
            {COLUNAS[c]}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function Mix({ e }: CtxCockpit) {
  const total = MIX.reduce((s, m) => s + m.valor, 0);
  const max = Math.max(...MIX.map(m => m.valor));
  const pct = (v: number) => `${Math.round((v / total) * 100)}%`;
  if (e.mix === 'barras') {
    return (
      <ul className="space-y-3">
        {MIX.map(m => (
          <li key={m.nome}>
            <div className="mb-1 flex justify-between text-sm"><span>{m.nome}</span><span className="tabular-nums text-muted-foreground"><b className="text-foreground">{m.valor}</b> · {pct(m.valor)}</span></div>
            <div className="h-3"><div className="h-full rounded-r" style={{ width: `${(m.valor / max) * 100}%`, background: m.cor }} /></div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-36 w-36 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<TooltipPizza total={total} />} wrapperStyle={{ zIndex: 10 }} />
            <Pie data={MIX} dataKey="valor" nameKey="nome" innerRadius="64%" outerRadius="96%" stroke="hsl(var(--card))" strokeWidth={2} isAnimationActive={false}>
              {MIX.map(m => <Cell key={m.nome} fill={m.cor} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-2xl font-extrabold leading-none tabular-nums">{total}</span>
          <span className="text-[11px] text-muted-foreground">12 meses</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-sm">
        {MIX.map(m => (
          <li key={m.nome} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: m.cor }} />
            <span className="flex-1">{m.nome}</span><b className="tabular-nums">{pct(m.valor)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TrocarMix({ e, mudar }: CtxCockpit) {
  return (
    <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Formato do gráfico">
      {(['circular', 'barras'] as const).map(f => (
        <button key={f} type="button" aria-pressed={e.mix === f} onClick={() => mudar(x => ({ ...x, mix: f }))}
          className={cn('h-7 rounded px-2 text-xs font-medium capitalize', e.mix === f ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{f}</button>
      ))}
    </div>
  );
}

function Evolucao({ hoje }: CtxCockpit) {
  const dados = RETAILS_12M.map((v, i) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - 11 + i, 1);
    return { mes: d.toLocaleDateString('pt-PT', { month: 'short' }).replace('.', ''), v };
  });
  const fechados = RETAILS_12M.slice(0, -1);
  const media = (fechados.reduce((s, v) => s + v, 0) / fechados.length).toFixed(1).replace('.', ',');
  return (
    <>
      <p className="mb-1 text-xs text-muted-foreground">Média de <b className="text-foreground">{media}</b> retails por mês fechado. O mês atual ainda está a decorrer.</p>
      <ResponsiveContainer width="100%" height={190}>
        <AreaChart data={dados} margin={{ top: 12, right: 12, bottom: 0, left: -28 }}>
          <defs>
            <linearGradient id="cockpit-evolucao" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1C69D4" stopOpacity={0.45} /><stop offset="100%" stopColor="#1C69D4" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="mes" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
          <YAxis domain={[0, 'auto']} allowDecimals={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v: number) => [v, 'Retails']} contentStyle={{ background: 'hsl(var(--popover))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 12 }} />
          <Area type="monotone" dataKey="v" stroke="#1C69D4" strokeWidth={2.5} fill="url(#cockpit-evolucao)" fillOpacity={1} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </>
  );
}

function Entregas({ negocios, setFoco, foco }: CtxCockpit) {
  const lista = negocios.filter(n => n.entrega).sort((a, b) => a.entrega!.getTime() - b.entrega!.getTime());
  return (
    <ul className="divide-y divide-border">
      {lista.map(n => (
        <li key={n.id}>
          <button type="button" aria-pressed={foco === n.id} onClick={() => setFoco(foco === n.id ? null : n.id)} className="flex w-full items-center gap-3 py-2.5 text-left text-sm hover:bg-muted/50">
            <b className="w-16 shrink-0 tabular-nums">{curta(n.entrega!)}</b>
            <span className="min-w-0 flex-1 truncate">{n.cliente}</span>
            <span className="text-muted-foreground">{n.modelo}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export const CONTEUDO: Record<WidgetId, (ctx: CtxCockpit) => JSX.Element | null> = {
  meta: Meta, tarefas: Tarefas, negocios: Negocios, notas: Notas, mix: Mix, evolucao: Evolucao, entregas: Entregas,
};
export const ACAO: Partial<Record<WidgetId, (ctx: CtxCockpit) => JSX.Element>> = { negocios: EscolherColunas, mix: TrocarMix };
