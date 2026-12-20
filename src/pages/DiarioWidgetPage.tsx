import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase, CalendarCheck, CheckCircle2, ChevronDown, ChevronRight, Eraser, FileSignature, Flame, Handshake, ParkingSquare,
  RefreshCw, Sparkles, X, type LucideIcon,
} from 'lucide-react';
import { client } from '@/clients';
import { ViewAsBanner } from '@/components/ViewAsBanner';
import { useRecordEditor } from '@/components/RecordEditor';
import { REGRA_ICONS } from '@/components/painel/AlertaCard';
import { ComporMensagem, MensagensLista } from '@/components/painel/MensagensPainel';
import { AcaoSheet } from '@/components/painel/AcaoSheet';
import { PedidosAprovacao } from '@/components/painel/PedidosAprovacao';
import { BaixasRecentes } from '@/components/painel/BaixasRecentes';
import { LimparPendentes } from '@/components/painel/LimparPendentes';
import { ResumoGrafico } from '@/components/painel/ResumoGrafico';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { saudacao, useDiario } from '@/hooks/useDiario';
import { formatDate } from '@/lib/viaturas';
import { cn } from '@/lib/utils';
import {
  chaveBaixa, DESTINO, principaisTarefas, REGRAS, ROTULO_CURTO, type AlertaGrupo, type AlertaItem, type RegraId, type Severidade, type TileKey,
} from '@/lib/painel';
import type { ControlRecord } from '@/types/data';

/* ── Widget do Diário (smartphone) ───────────────────────────────────────────
 * O tab Diário em formato de widget: ecrã único, escuro, com a estética do
 * cabeçalho do Diário (fundo da marca, vidro, tipo de letra BMW Type Next) e a
 * risca M. Mostra TODA a informação do tab — resumo, quadrados do dia (com as
 * listas completas), pendências por tema, prioridades, todas as regras com todos
 * os itens, mensagens, regras em dia e baixas — para o utilizador com sessão
 * iniciada (ou o simulado em "ver como"), com o mesmo escopo por omissão
 * ("Os meus" para quem é comercial). Os números vêm de useDiario, os mesmos do tab.
 * ──────────────────────────────────────────────────────────────────────────── */

/* Cores por severidade, afinadas para o fundo escuro. */
const SEV: Record<Severidade, { chip: string; icone: string; barra: string }> = {
  alta: { chip: 'bg-red-500/20 text-red-200', icone: 'bg-red-500/20 text-red-300', barra: 'bg-red-400' },
  media: { chip: 'bg-amber-400/20 text-amber-100', icone: 'bg-amber-400/15 text-amber-200', barra: 'bg-amber-300' },
  info: { chip: 'bg-sky-400/20 text-sky-100', icone: 'bg-sky-400/15 text-sky-200', barra: 'bg-sky-300' },
};

const STATUS: Record<string, { rotulo: string; cor: string }> = {
  Carteira: { rotulo: 'Carteira', cor: 'bg-amber-400/20 text-amber-100' },
  Matricula: { rotulo: 'Matrícula', cor: 'bg-cyan-400/20 text-cyan-100' },
  Retail: { rotulo: 'Retail', cor: 'bg-sky-400/20 text-sky-100' },
};

/** Cartão de vidro: a "peça" de widget. */
function Peca({ children, className, ...rest }: React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest}
      className={cn('relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.06] p-4 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)] backdrop-blur-xl', className)}>
      {children}
    </section>
  );
}

/** A risca M (azul claro · azul escuro · vermelho). */
function RiscaM({ className }: { className?: string }) {
  return (
    <span className={cn('flex h-1 overflow-hidden rounded-full', className)} aria-hidden>
      <span className="flex-1 bg-[#0066B1]" /><span className="flex-1 bg-[#2B3F84]" /><span className="flex-1 bg-[#E22718]" />
    </span>
  );
}

function Dias({ item }: { item: AlertaItem }) {
  const cls = 'whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums';
  if (item.chip) return <span className={cn(cls, SEV[item.severidade].chip)}>{item.chip}</span>;
  if (item.dias === null) return <span className={cn(cls, 'bg-white/10 text-white/60')} title="Sem data de entrada registada">s/ data</span>;
  return <span className={cn(cls, SEV[item.severidade].chip)}>{item.dias === 0 ? 'hoje' : `${item.dias} d`}</span>;
}

function LinhaAlerta({ item, mostrarResp, onAbrir, prefixo }: {
  item: AlertaItem; mostrarResp: boolean; onAbrir?: (i: AlertaItem) => void; prefixo?: React.ReactNode;
}) {
  const interativo = !!(item.registo && onAbrir);
  const corpo = (
    <>
      {prefixo}
      <div className="min-w-0 flex-1 text-left">
        <div className="truncate text-sm font-medium text-white">{item.titulo}</div>
        <div className="line-clamp-2 text-xs text-white/55">{item.detalhe}</div>
      </div>
      {item.nota && <span className="shrink-0 text-xs font-semibold tabular-nums text-white/70">{item.nota}</span>}
      {mostrarResp && item.resp && <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/70">{item.resp}</span>}
      <Dias item={item} />
      {interativo && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/40" />}
    </>
  );
  return interativo ? (
    <button type="button" onClick={() => onAbrir!(item)}
      className="flex w-full items-center gap-2 rounded-xl px-2 py-2.5 active:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
      {corpo}
    </button>
  ) : <div className="flex items-center gap-2 px-2 py-2.5">{corpo}</div>;
}

/** Uma regra do Diário: cabeçalho compacto; aberta mostra a ação pedida e TODOS os itens. */
function RegraPeca({ grupo, aberta, onAlternar, mostrarResp, onAbrir, destino, onLimpar }: {
  grupo: AlertaGrupo; aberta: boolean; onAlternar: () => void; mostrarResp: boolean;
  onAbrir: (i: AlertaItem) => void; destino: { path: string; label: string } | null; onLimpar?: () => void;
}) {
  const { regra, itens, urgentes } = grupo;
  const Icon = REGRA_ICONS[regra.id];
  const sev: Severidade = urgentes > 0 ? 'alta' : regra.base;
  return (
    <Peca className="p-0" id={`w-regra-${regra.id}`} data-testid={`w-regra-${regra.id}`}>
      <span className={cn('absolute inset-x-0 top-0 h-0.5', SEV[sev].barra)} aria-hidden />
      <button type="button" onClick={onAlternar} aria-expanded={aberta}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40">
        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl', SEV[sev].icone)}><Icon className="h-[18px] w-[18px]" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold leading-snug text-white">{regra.titulo}</span>
          <span className="block text-[10px] font-medium uppercase tracking-wider text-white/45">{regra.para}</span>
        </span>
        <span className="flex flex-col items-end">
          <span className={cn('grid h-7 min-w-[1.75rem] place-items-center rounded-full px-2 text-sm font-bold tabular-nums', SEV[sev].chip)}>{itens.length}</span>
          {urgentes > 0 && <span className="mt-0.5 text-[10px] font-semibold text-red-300">{urgentes} urg.</span>}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-white/50 transition-transform', aberta && 'rotate-180')} />
      </button>
      {aberta && (
        <div className="border-t border-white/10 px-2 pb-2">
          <p className="px-2 pt-3 text-xs leading-relaxed text-white/65">{regra.acao}</p>
          <ul className="mt-1 divide-y divide-white/[0.07]">
            {itens.map(i => <li key={i.id}><LinhaAlerta item={i} mostrarResp={mostrarResp} onAbrir={onAbrir} /></li>)}
          </ul>
          {(destino || onLimpar) && (
            <div className="flex items-center justify-end gap-4 border-t border-white/10 px-2 pt-2 text-xs">
              {onLimpar && (
                <button type="button" onClick={onLimpar} className="inline-flex items-center gap-1 font-medium text-white/60 active:text-white">
                  <Eraser className="h-3 w-3" /> Limpar
                </button>
              )}
              {destino && (
                <Link to={destino.path} className="inline-flex items-center gap-0.5 font-medium text-white/60 active:text-white">
                  {destino.label} <ChevronRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </Peca>
  );
}

/** A lista completa (sem cortes) por trás de um quadrado do dia. */
function ListaDia({ registos, mostrarResp, onAbrir }: { registos: ControlRecord[]; mostrarResp: boolean; onAbrir?: (id: string) => void }) {
  if (registos.length === 0) return <p className="py-10 text-center text-sm text-white/60">Nada a mostrar.</p>;
  return (
    <ul className="divide-y divide-white/[0.07]">
      {registos.map((r, i) => {
        const st = STATUS[r.status] ?? { rotulo: r.status, cor: 'bg-white/10 text-white/70' };
        const corpo = (
          <>
            <div className="min-w-0 flex-1 text-left">
              <div className="truncate text-sm font-medium text-white">{[r.model, r.version].filter(Boolean).join(' ') || 'Viatura'}</div>
              <div className="line-clamp-2 text-xs text-white/55">
                {r.cliente || 'sem cliente'}{r.mat ? ` · ${r.mat}` : r.chas ? ` · …${r.chas.slice(-7)}` : ''}
                {r.mes1 ? ` · entrega ${r.mes1}` : ''}{r.neg ? ` · neg. ${formatDate(r.neg)}` : ''}
              </div>
            </div>
            {mostrarResp && r.resp && <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/70">{r.resp}</span>}
            <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold', st.cor)}>{st.rotulo}</span>
            {r.id && onAbrir && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/40" />}
          </>
        );
        return (
          <li key={r.id ?? `${r.chas}-${i}`}>
            {r.id && onAbrir
              ? <button type="button" onClick={() => onAbrir(r.id!)} className="flex w-full items-center gap-2 rounded-xl px-1 py-2.5 active:bg-white/10">{corpo}</button>
              : <div className="flex items-center gap-2 px-1 py-2.5">{corpo}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export default function DiarioWidgetPage() {
  const d = useDiario();
  const {
    email, nome, nomeSaudacao, isAdmin, canView, podeAbrirRegistos, hoje, atualizadoEm, carregar, recarregarTudo,
    resps, eu, escopoAtual, setEscopo, mostrarResp, genius, reportaA, grupos, resumo, detalheDia, mensagens, baixas,
    apagarMensagem, removerNotificacao, pendentesAprovacao, pedidos,
  } = d;
  const { urgentes, acionaveis, avisos, temPendencias } = d.contagens;
  const { openEditor } = useRecordEditor();
  const [acao, setAcao] = useState<AlertaItem | null>(null);
  const [limpar, setLimpar] = useState<RegraId | null>(null);
  const [tile, setTile] = useState<TileKey | null>(null);
  const [abertas, setAbertas] = useState<Set<RegraId>>(() => new Set());
  const [aAtualizar, setAAtualizar] = useState(false);
  const regrasRef = useRef<HTMLDivElement>(null);

  // Ecrã inteiro escuro: o fundo da página (visível no "elástico" do iOS) acompanha o widget.
  useEffect(() => {
    const anterior = document.body.style.backgroundColor;
    document.body.style.backgroundColor = 'hsl(var(--brand-dark))';
    return () => { document.body.style.backgroundColor = anterior; };
  }, []);

  const principais = useMemo(() => principaisTarefas(grupos), [grupos]);
  const comItens = grupos.filter(g => g.itens.length > 0);
  const emDia = grupos.filter(g => g.itens.length === 0);

  const alternarRegra = (id: RegraId) => setAbertas(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Tocar num tema do gráfico abre essa regra e leva até ela.
  const irParaRegra = (id: RegraId) => {
    setAbertas(prev => new Set(prev).add(id));
    requestAnimationFrame(() => document.getElementById(`w-regra-${id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
  };
  const atualizar = async () => {
    setAAtualizar(true);
    try { await recarregarTudo(); } finally { setAAtualizar(false); }
  };

  const tiles: { key: TileKey; label: string; valor: number; icon: LucideIcon; titulo: string; descricao: string }[] = [
    { key: 'negocios', label: 'Negócios', valor: resumo.negociosHoje, icon: Handshake, titulo: 'Negócios fechados hoje', descricao: 'Negócios que entraram em carteira hoje.' },
    { key: 'matriculas', label: 'Matrículas', valor: resumo.matriculasHoje, icon: FileSignature, titulo: 'Matrículas de hoje', descricao: 'Viaturas cuja matrícula tem data de hoje.' },
    { key: 'entregas', label: 'Entregas', valor: resumo.entregasHoje, icon: CalendarCheck, titulo: 'Entregas de hoje', descricao: 'Viaturas com certificado de entrega (retail) de hoje.' },
    { key: 'parque', label: 'Parque', valor: resumo.emParque, icon: ParkingSquare, titulo: 'Viaturas em parque', descricao: 'Em parque e ainda por entregar.' },
    { key: 'carteira', label: 'Carteira', valor: resumo.carteira, icon: Briefcase, titulo: 'Carteira por entregar', descricao: 'Negócios fechados ainda por entregar, por mês previsto.' },
  ];
  const tileAtivo = tiles.find(t => t.key === tile) ?? null;
  const dataLonga = hoje.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const hora = (atualizadoEm ?? hoje).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="dark min-h-[100dvh] bg-brand-dark font-sans text-white antialiased" data-testid="diario-widget">
      <ViewAsBanner />
      {/* Luzes de fundo, as mesmas do cabeçalho do Diário. */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-primary/35 blur-3xl" />
        <div className="absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-brand-primary/15 blur-3xl" />
        <div className="absolute -bottom-24 right-0 h-64 w-64 rounded-full bg-brand-primary/10 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-md space-y-3 px-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        {/* Barra do widget */}
        <header className="flex items-center gap-2.5 px-1">
          <img src={client.logo.src} alt={client.logo.alt} className="h-8 w-8 shrink-0 object-contain" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">{client.name} {client.nameAccent}</p>
            <p className="text-base font-bold tracking-tight">Diário</p>
          </div>
          <button type="button" onClick={atualizar} aria-label="Atualizar" title={`Atualizado às ${hora}`} data-testid="w-atualizar"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-[11px] font-medium text-white/80 active:bg-white/20">
            <RefreshCw className={cn('h-3.5 w-3.5', aAtualizar && 'animate-spin')} /> {hora}
          </button>
          <Link to="/painel" aria-label="Fechar o widget e abrir o Diário" title="Abrir o Diário completo"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white/80 active:bg-white/20">
            <X className="h-4 w-4" />
          </Link>
        </header>

        {!d.pronto ? (
          <Peca className="grid h-64 place-items-center text-sm text-white/60">A carregar o diário…</Peca>
        ) : (
          <>
            {/* Resumo do dia */}
            <Peca className="p-5" data-testid="w-resumo">
              <RiscaM className="mb-4 w-14" />
              <p className="text-[11px] font-medium uppercase tracking-wider text-white/55">{dataLonga}</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">
                {saudacao(hoje.getHours())}{nomeSaudacao ? `, ${nomeSaudacao}` : ''}
              </h1>
              <p className="mt-1 text-sm text-white/70" data-testid="w-resumo-texto">
                {acionaveis === 0 && avisos === 0 ? 'Tudo em dia. Bom trabalho!' : acionaveis === 0 ? 'Nada a exigir ação.' : 'O teu dia, de relance.'}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[
                  { rotulo: 'Pendências', valor: acionaveis, cor: 'text-white' },
                  { rotulo: 'Urgentes', valor: urgentes, cor: urgentes > 0 ? 'text-red-300' : 'text-white' },
                  { rotulo: 'Avisos', valor: avisos, cor: 'text-sky-200' },
                ].map(s => (
                  <div key={s.rotulo} className="rounded-2xl bg-black/20 px-3 py-2.5">
                    <p className={cn('text-3xl font-bold leading-none tabular-nums', s.cor)}>{s.valor}</p>
                    <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">{s.rotulo}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center gap-2">
                <label className="sr-only" htmlFor="w-escopo">Ver</label>
                <select id="w-escopo" value={escopoAtual} onChange={e => setEscopo(e.target.value)} data-testid="w-escopo"
                  className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-white/40">
                  <option value="equipa" className="text-slate-900">Toda a equipa</option>
                  {eu && <option value="meus" className="text-slate-900">Os meus ({[eu, ...reportaA].join(' + ')})</option>}
                  {resps.filter(r => r !== eu).map(r => <option key={r} value={r} className="text-slate-900">{r}</option>)}
                  {genius.map(g => <option key={g.valor} value={g.valor} className="text-slate-900">{g.nome} (Genius)</option>)}
                </select>
                {isAdmin && <ComporMensagem autorEmail={email} autorNome={nome} onEnviada={carregar} />}
              </div>
            </Peca>

            {/* Quadrados do dia */}
            <Peca className="p-3" data-testid="w-tiles">
              <div className="grid grid-cols-5 gap-1.5">
                {tiles.map(t => (
                  <button key={t.key} type="button" onClick={() => setTile(t.key)} data-testid={`w-tile-${t.key}`}
                    aria-label={`${t.titulo}: ${t.valor}`}
                    className="flex flex-col items-center rounded-2xl bg-black/20 px-1 py-2.5 active:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
                    <t.icon className="h-4 w-4 text-white/55" />
                    <span className="mt-1 text-xl font-bold leading-none tabular-nums">{t.valor}</span>
                    <span className="mt-1 w-full truncate text-center text-[9px] font-semibold uppercase tracking-wide text-white/50">{t.label}</span>
                  </button>
                ))}
              </div>
            </Peca>

            {/* Pendências por tema (o mesmo gráfico do Diário) */}
            <div className="rounded-3xl backdrop-blur-xl [&>div]:rounded-3xl [&>div]:p-4">
              <ResumoGrafico grupos={grupos} selecao={new Set()} onAlternar={irParaRegra} onLimparFiltro={() => undefined} />
            </div>

            {/* Pedidos de aprovação */}
            <div className="empty:hidden [&>section]:rounded-3xl">
              <PedidosAprovacao pedidos={pedidos} isAdmin={isAdmin} onMudou={recarregarTudo} />
            </div>

            {/* Mensagens da administração */}
            <div className="empty:hidden [&_article]:rounded-3xl [&_article]:backdrop-blur-xl">
              <MensagensLista mensagens={mensagens} isAdmin={isAdmin}
                onApagarParaMim={apagarMensagem} onApagada={removerNotificacao} />
            </div>

            {/* Para tratar primeiro */}
            {principais.length > 0 && (
              <Peca className="px-2 pb-2" data-testid="w-prioridades">
                <h2 className="flex items-center gap-2 px-2 text-xs font-bold uppercase tracking-wider text-white/70">
                  <Flame className="h-4 w-4 text-red-300" /> Para tratar primeiro
                </h2>
                <ol className="mt-1 divide-y divide-white/[0.07]">
                  {principais.map((t, i) => {
                    const Icon = REGRA_ICONS[t.regra];
                    return (
                      <li key={t.id}>
                        <LinhaAlerta item={{ ...t, detalhe: `${t.detalhe} · ${REGRAS[t.regra].titulo}` }} mostrarResp={mostrarResp} onAbrir={setAcao}
                          prefixo={<>
                            <span className="w-3 shrink-0 text-center text-xs font-bold tabular-nums text-white/45">{i + 1}</span>
                            <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-lg', SEV[t.severidade].icone)}><Icon className="h-3.5 w-3.5" /></span>
                          </>} />
                      </li>
                    );
                  })}
                </ol>
              </Peca>
            )}

            {/* Todas as regras, com todos os itens */}
            <div ref={regrasRef} className="space-y-3" data-testid="w-regras">
              {comItens.length > 0 && (
                <h2 className="flex items-center justify-between px-2 pt-1 text-xs font-bold uppercase tracking-wider text-white/60">
                  Pendências e avisos
                  <button type="button" className="text-[11px] font-medium normal-case tracking-normal text-white/60 active:text-white"
                    onClick={() => setAbertas(abertas.size === comItens.length ? new Set() : new Set(comItens.map(g => g.regra.id)))}>
                    {abertas.size === comItens.length ? 'Fechar todas' : 'Abrir todas'}
                  </button>
                </h2>
              )}
              {comItens.map(g => {
                const dest = DESTINO[g.regra.id];
                return (
                  <RegraPeca key={g.regra.id} grupo={g} aberta={abertas.has(g.regra.id)} onAlternar={() => alternarRegra(g.regra.id)}
                    mostrarResp={mostrarResp} onAbrir={setAcao}
                    destino={canView(dest.tab) ? { path: dest.path, label: dest.label } : null}
                    onLimpar={isAdmin && g.regra.id !== 'seguro-pendente' ? () => setLimpar(g.regra.id) : undefined} />
                );
              })}
            </div>

            {!temPendencias && (
              <Peca className="grid place-items-center py-10 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-400/15 text-emerald-300"><Sparkles className="h-6 w-6" /></span>
                <p className="mt-3 text-base font-bold">Sem pendências</p>
                <p className="text-sm text-white/60">Nenhuma das regras de acompanhamento tem nada a assinalar.</p>
              </Peca>
            )}

            {/* Regras em dia */}
            {temPendencias && emDia.length > 0 && (
              <Peca className="py-3" data-testid="w-em-dia">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Em dia
                </p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {emDia.map(g => <li key={g.regra.id} className="rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] text-white/70">{ROTULO_CURTO[g.regra.id]}</li>)}
                </ul>
              </Peca>
            )}

            <footer className="flex items-center justify-between px-2 pt-1 text-xs text-white/50 [&_button]:text-white/60">
              <BaixasRecentes baixas={baixas} email={email} isAdmin={isAdmin} pendentes={pendentesAprovacao} onMudou={carregar} />
              <Link to="/painel" className="inline-flex items-center gap-0.5 font-medium active:text-white">Diário completo <ChevronRight className="h-3 w-3" /></Link>
            </footer>
            <RiscaM className="mx-auto w-20 opacity-70" />
          </>
        )}
      </div>

      {/* Lista completa de um quadrado do dia */}
      <Sheet open={!!tileAtivo} onOpenChange={o => { if (!o) setTile(null); }}>
        <SheetContent side="bottom" className="dark max-h-[85dvh] overflow-y-auto rounded-t-3xl border-white/10 bg-brand-dark pb-[calc(env(safe-area-inset-bottom)+1rem)] font-sans text-white">
          {tileAtivo && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle className="text-white">{tileAtivo.titulo} <span className="tabular-nums text-white/50">({detalheDia[tileAtivo.key].length})</span></SheetTitle>
                <SheetDescription className="text-white/60">{tileAtivo.descricao}</SheetDescription>
              </SheetHeader>
              <div className="mt-3">
                <ListaDia registos={detalheDia[tileAtivo.key]} mostrarResp={mostrarResp}
                  onAbrir={podeAbrirRegistos ? id => { setTile(null); openEditor(id); } : undefined} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AcaoSheet item={acao} email={email} podeEditor={podeAbrirRegistos} isAdmin={isAdmin}
        pendente={!!acao?.registo && pendentesAprovacao.has(chaveBaixa(acao.regra, acao.registo.id))} onAbrirFicha={openEditor}
        onClose={() => setAcao(null)} onFeito={recarregarTudo} />

      {isAdmin && (
        <LimparPendentes grupo={limpar ? grupos.find(g => g.regra.id === limpar && g.itens.length > 0) ?? null : null}
          email={email} onClose={() => setLimpar(null)} onFeito={recarregarTudo} />
      )}
    </div>
  );
}
