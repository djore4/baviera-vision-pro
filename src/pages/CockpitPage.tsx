import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, EyeOff, FlaskConical, GripVertical, Maximize2, Minimize2, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { toast } from 'sonner';
import { ACAO, CONTEUDO, type CtxCockpit } from '@/components/cockpit/widgets';
import {
  TODOS, WIDGETS, estadoInicial, guardarCockpit, lerCockpit, moverPara, negociosDemo,
  type EstadoCockpit, type WidgetId,
} from '@/lib/cockpit';
import { cn } from '@/lib/utils';

/* ── Cockpit (protótipo, só administradores) ──────────────────────────────────
 * O espaço pessoal do vendedor. Ver lib/cockpit: dados fictícios, tudo guardado só neste browser.
 * "Personalizar" mostra os controlos: arrastar (rato) ou setas (toque), alargar, esconder e
 * voltar a adicionar do catálogo.
 * ──────────────────────────────────────────────────────────────────────────── */

const btn = 'inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const ctl = 'grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export default function CockpitPage() {
  const [hoje] = useState(() => new Date());
  const negocios = useMemo(() => negociosDemo(hoje), [hoje]);
  const [e, setE] = useState<EstadoCockpit>(() => lerCockpit(hoje));
  const [editar, setEditar] = useState(false);
  const [foco, setFoco] = useState<string | null>(null);
  const [arrasto, setArrasto] = useState<WidgetId | null>(null);
  const [sobre, setSobre] = useState<WidgetId | null>(null);

  useEffect(() => guardarCockpit(e), [e]);

  const apagar: CtxCockpit['apagar'] = (tipo, id) => {
    const lista = e[tipo] as { id: string }[];
    const i = lista.findIndex(x => x.id === id);
    if (i < 0) return;
    const item = lista[i];
    setE(x => ({ ...x, [tipo]: (x[tipo] as { id: string }[]).filter(y => y.id !== id) }));
    toast(tipo === 'notas' ? 'Nota apagada' : 'Tarefa apagada', {
      action: { label: 'Anular', onClick: () => setE(x => { const l = [...(x[tipo] as { id: string }[])]; l.splice(i, 0, item); return { ...x, [tipo]: l }; }) },
    });
  };
  const ctx: CtxCockpit = { e, mudar: setE, negocios, hoje, foco, setFoco, apagar };

  const vizinho = (id: WidgetId, d: 1 | -1) => setE(x => {
    const alvo = x.ordem[x.ordem.indexOf(id) + d];
    return alvo ? { ...x, ordem: moverPara(x.ordem, id, alvo) } : x;
  });
  const esconder = (id: WidgetId) => setE(x => ({ ...x, ordem: x.ordem.filter(y => y !== id) }));
  const adicionar = (id: WidgetId) => setE(x => ({ ...x, ordem: [...x.ordem, id] }));
  const alargar = (id: WidgetId) => setE(x => ({ ...x, largos: x.largos.includes(id) ? x.largos.filter(y => y !== id) : [...x.largos, id] }));
  // Repõe só a disposição: as tarefas e notas ficam.
  const repor = () => setE(x => { const b = estadoInicial(hoje); return { ...x, ordem: b.ordem, largos: b.largos, colunas: b.colunas, mix: b.mix }; });

  const escondidos = TODOS.filter(i => !e.ordem.includes(i));
  const clienteFoco = negocios.find(n => n.id === foco);

  return (
    <div className="mx-auto max-w-6xl space-y-4 animate-fade-in">
      <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
        <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
        <span><b>Protótipo, só visível para administradores.</b> Os números e clientes são fictícios. O que escreveres fica apenas neste browser.</span>
      </p>

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">O meu Cockpit</h1>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{hoje.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <div className="flex gap-2">
          {editar && <button type="button" className={btn} onClick={repor}><RotateCcw className="h-4 w-4" />Repor</button>}
          <button type="button" aria-pressed={editar} onClick={() => setEditar(v => !v)} className={cn(btn, editar && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90')}>
            {editar ? <><Check className="h-4 w-4" />Concluir</> : <><SlidersHorizontal className="h-4 w-4" />Personalizar</>}
          </button>
        </div>
      </header>

      {editar && (
        <section aria-label="Adicionar widgets" className="rounded-xl border border-dashed border-primary/50 p-3">
          <h2 className="mb-2 text-sm font-semibold">Adicionar</h2>
          {escondidos.length === 0 ? <p className="text-sm text-muted-foreground">Já tens todos os widgets no teu Cockpit.</p> : (
            <div className="flex flex-wrap gap-2">
              {escondidos.map(id => (
                <button key={id} type="button" onClick={() => adicionar(id)} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left hover:border-primary">
                  <Plus className="h-4 w-4 text-primary" />
                  <span><span className="block text-sm font-medium">{WIDGETS[id].titulo}</span><span className="block text-xs text-muted-foreground">{WIDGETS[id].pergunta}</span></span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {clienteFoco && (
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-card px-3 py-1.5 text-sm shadow-sm">
          <span>Tarefas e notas de <b>{clienteFoco.cliente}</b>. As novas ficam ligadas a este cliente.</span>
          <button type="button" className={ctl} aria-label="Ver tudo" onClick={() => setFoco(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {e.ordem.length === 0 && <p className="rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">O teu Cockpit está vazio. Escolhe "Personalizar" para adicionar widgets.</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {e.ordem.map((id, i) => {
          const Corpo = CONTEUDO[id];
          const Acao = ACAO[id];
          const largo = e.largos.includes(id);
          const { titulo, pergunta } = WIDGETS[id];
          return (
            <section key={id} aria-label={titulo} draggable={editar}
              onDragStart={ev => { setArrasto(id); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', id); }}
              onDragOver={ev => { if (arrasto) { ev.preventDefault(); setSobre(id); } }}
              onDrop={ev => { ev.preventDefault(); if (arrasto) setE(x => ({ ...x, ordem: moverPara(x.ordem, arrasto, id) })); setArrasto(null); setSobre(null); }}
              onDragEnd={() => { setArrasto(null); setSobre(null); }}
              className={cn('min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm', largo && 'lg:col-span-2',
                editar && 'border-dashed border-primary/50 lg:cursor-grab', arrasto === id && 'opacity-40', sobre === id && arrasto !== id && 'ring-2 ring-primary')}>
              <div className={cn('flex min-h-8 items-center justify-between gap-2', editar ? 'lg:mb-3' : 'mb-3')}>
                <div className="flex min-w-0 items-center gap-2">
                  {editar && <GripVertical className="hidden h-4 w-4 shrink-0 text-muted-foreground lg:block" />}
                  <div className="min-w-0"><h2 className="truncate text-sm font-semibold">{titulo}</h2><p className="truncate text-xs text-muted-foreground">{pergunta}</p></div>
                </div>
                {editar ? (
                  <div className="flex shrink-0">
                    <button type="button" className={ctl} disabled={i === 0} aria-label={`Subir ${titulo}`} onClick={() => vizinho(id, -1)}><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" className={ctl} disabled={i === e.ordem.length - 1} aria-label={`Descer ${titulo}`} onClick={() => vizinho(id, 1)}><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" className={cn(ctl, 'hidden lg:grid')} aria-label={`${largo ? 'Estreitar' : 'Alargar'} ${titulo}`} onClick={() => alargar(id)}>{largo ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
                    <button type="button" className={ctl} aria-label={`Esconder ${titulo}`} onClick={() => esconder(id)}><EyeOff className="h-4 w-4" /></button>
                  </div>
                ) : Acao && <Acao {...ctx} />}
              </div>
              {/* No telemóvel, a personalizar mostram-se só os títulos: ordenar sem fazer scroll. */}
              <div className={editar ? 'hidden lg:block' : undefined}><Corpo {...ctx} /></div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
