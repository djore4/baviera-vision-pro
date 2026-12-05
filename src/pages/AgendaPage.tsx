import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Loader2, Pencil, Search, Trash2, User, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/App';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { btnPrimary, btnSecondary, chip } from '@/lib/chip';
import { cn } from '@/lib/utils';
import { formatMatricula } from '@/lib/viaturaFormat';
import { nomeCurto } from '@/lib/nome';
import {
  AGENDA_LOCAL, HORA_INI, SLOTS_DIA, TIPO_RESERVA, apagarReserva, ativaEm, carregarReservas, carregarResponsaveis,
  carregarViaturasAgenda, duracao, fmtDiaHora, gravarReserva, horaNoDia, isFimDeSemana, paraInputLocal, segmentos,
  segundaDaSemana, slotParaData, somaDias, inicioDoDia,
  type Reserva, type Responsavel, type TipoReserva, type ViaturaAgenda,
} from '@/lib/agenda';

/* ── Tab Agenda (Vendas VN) ───────────────────────────────────────────────────
 * Ocupação das demos de Aveiro: uma coluna por viatura (matrícula e modelo) e, na
 * vertical, os dias (fins de semana realçados) com slots de 1 hora das 8h às 20h.
 * Clicar (ou arrastar na vertical) em slots livres cria uma reserva; clicar numa
 * reserva mostra os detalhes. Ver src/lib/agenda.ts.
 * ──────────────────────────────────────────────────────────────────────────── */

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const VISTAS = [
  { dias: 3, slotH: 32, label: '3 dias' },
  { dias: 7, slotH: 22, label: 'Semana' },
  { dias: 14, slotH: 15, label: '2 semanas' },
] as const;
const DIA_H = 24;   // faixa com o nome do dia, no topo de cada bloco
// Larguras (px): coluna das horas à esquerda e mínimo de cada coluna de viatura (cabe a matrícula).
const MEDIDAS = { desktop: { horasW: 72, colMin: 58 }, mobile: { horasW: 52, colMin: 52 } };
const SLOT_H_TOQUE = 30; // no telemóvel cada hora tem pelo menos isto de altura (alvo de toque)

interface Form {
  id: string | null;
  chassis: string;
  inicio: string; // datetime-local
  fim: string;
  tipo: TipoReserva;
  responsavel: string; // email ou "nome:<nome>" quando não há email
  cliente_nome: string;
  notas: string;
}

interface Selecao { chassis: string; dia: number; a: number; b: number }

const respKey = (r: Responsavel) => r.email ?? `nome:${r.nome}`;
const tituloViatura = (v: ViaturaAgenda | undefined) => (v ? [v.modelo, v.versao].filter(Boolean).join(' ') || 'Sem modelo' : 'Viatura');
/* Cabeçalho da coluna: só a versão (a matrícula, por cima, já identifica a viatura). */
const versaoViatura = (v: ViaturaAgenda) => v.versao?.trim() || v.modelo?.trim() || '—';

export default function AgendaPage() {
  const { session } = useAuth();
  const { canEdit, me, effectiveEmail } = usePermissions();
  const pode = canEdit('agenda');
  const email = (effectiveEmail ?? session?.user.email ?? '').toLowerCase();

  const isMobile = useIsMobile();
  const { horasW: HORAS_W, colMin: COL_MIN } = isMobile ? MEDIDAS.mobile : MEDIDAS.desktop;
  // No telemóvel abre em 3 dias (até a pessoa escolher outra vista).
  const [vistaEscolhida, setVistaIdx] = useState<number | null>(null);
  const vistaIdx = vistaEscolhida ?? (isMobile ? 0 : 1);
  const v0 = VISTAS[vistaIdx];
  const vista = { ...v0, slotH: isMobile ? Math.max(v0.slotH, SLOT_H_TOQUE) : v0.slotH };
  const [inicio, setInicio] = useState<Date>(() => segundaDaSemana(new Date()));
  const [viaturas, setViaturas] = useState<ViaturaAgenda[] | null>(null);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [responsaveis, setResponsaveis] = useState<Responsavel[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [now, setNow] = useState(() => new Date());

  const [detalhe, setDetalhe] = useState<Reserva | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [aGravar, setAGravar] = useState(false);
  const [selecao, setSelecao] = useState<Selecao | null>(null);
  const selRef = useRef<Selecao | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const dias = useMemo(() => Array.from({ length: vista.dias }, (_, i) => somaDias(inicio, i)), [inicio, vista.dias]);
  const fimJanela = useMemo(() => somaDias(inicio, vista.dias), [inicio, vista.dias]);
  const blocoH = DIA_H + SLOTS_DIA * vista.slotH; // altura de um dia
  const alturaTotal = blocoH * vista.dias;
  const yHora = (dia: number, horas: number) => dia * blocoH + DIA_H + horas * vista.slotH;

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    carregarViaturasAgenda().then(setViaturas).catch((e: { code?: string; message?: string }) => {
      setViaturas([]);
      setErro(e?.code === 'PGRST202' || e?.code === '42883'
        ? 'A agenda ainda não existe na base de dados (migração por aplicar).'
        : e?.message ?? 'Erro ao carregar as viaturas.');
    });
    carregarResponsaveis().then(setResponsaveis).catch(() => setResponsaveis([]));
  }, []);

  const recarregar = useCallback(async () => {
    try { setReservas(await carregarReservas(inicio, fimJanela)); }
    catch (e) { setErro((e as { message?: string }).message ?? 'Erro ao carregar as reservas.'); }
  }, [inicio, fimJanela]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  // Outras pessoas também agendam: atualiza ao voltar ao separador e de minuto a minuto.
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') void recarregar(); };
    document.addEventListener('visibilitychange', f);
    const t = setInterval(f, 60_000);
    return () => { document.removeEventListener('visibilitychange', f); clearInterval(t); };
  }, [recarregar]);

  // Abre a mostrar o dia de hoje.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !viaturas) return;
    const i = dias.findIndex(d => d.getTime() === inicioDoDia(new Date()).getTime());
    el.scrollTop = i > 0 ? i * blocoH : 0;
  }, [viaturas, dias, blocoH]);

  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/-/g, '');
    if (!viaturas) return [];
    if (!t) return viaturas;
    return viaturas.filter(v => `${v.modelo ?? ''} ${v.versao ?? ''} ${v.matricula ?? ''}`.toLowerCase().replace(/-/g, '').includes(t));
  }, [viaturas, q]);

  const porViatura = useMemo(() => {
    const m = new Map<string, Reserva[]>();
    for (const r of reservas) { if (!m.has(r.chassis)) m.set(r.chassis, []); m.get(r.chassis)!.push(r); }
    return m;
  }, [reservas]);
  const viaturaDe = useMemo(() => new Map((viaturas ?? []).map(v => [v.chassis, v])), [viaturas]);

  const ocupadasAgora = useMemo(() => new Set(reservas.filter(r => ativaEm(r, now)).map(r => r.chassis)).size, [reservas, now]);
  const hojeIdx = dias.findIndex(d => d.getTime() === inicioDoDia(now).getTime());
  const horaAgora = horaNoDia(now);
  const yAgora = hojeIdx >= 0 && horaAgora !== null ? yHora(hojeIdx, horaAgora) : null;

  /* ── Formulário ── */
  const eu = useMemo<Responsavel>(() => ({ nome: nomeCurto(me?.nome, email) || email, email: email || null }), [me, email]);
  const opcoesResp = useMemo(() => {
    const l = [...responsaveis];
    if (eu.email && !l.some(r => r.email === eu.email)) l.unshift(eu);
    if (form) {
      const atual = detalheResp(form, reservas);
      if (atual && !l.some(r => respKey(r) === respKey(atual))) l.push(atual);
    }
    return l;
  }, [responsaveis, eu, form, reservas]);

  function novaReserva(chassis: string, de: Date, ate: Date) {
    if (!pode) return;
    setForm({
      id: null, chassis, inicio: paraInputLocal(de), fim: paraInputLocal(ate), tipo: 'interno',
      responsavel: respKey(eu), cliente_nome: '', notas: '',
    });
  }

  function editar(r: Reserva) {
    setDetalhe(null);
    setForm({
      id: r.id, chassis: r.chassis, inicio: paraInputLocal(new Date(r.inicio)), fim: paraInputLocal(new Date(r.fim)),
      tipo: r.tipo, responsavel: r.responsavel_email ?? `nome:${r.responsavel_nome}`,
      cliente_nome: r.cliente_nome ?? '', notas: r.notas ?? '',
    });
  }

  async function gravar() {
    if (!form) return;
    const de = new Date(form.inicio);
    const ate = new Date(form.fim);
    if (Number.isNaN(de.getTime()) || Number.isNaN(ate.getTime())) { toast.error('Indica o início e o fim.'); return; }
    if (ate <= de) { toast.error('O fim tem de ser depois do início.'); return; }
    if (form.tipo === 'cliente' && !form.cliente_nome.trim()) { toast.error('Indica o nome do cliente.'); return; }
    const resp = opcoesResp.find(r => respKey(r) === form.responsavel);
    if (!resp) { toast.error('Escolhe o responsável.'); return; }
    setAGravar(true);
    try {
      await gravarReserva(form.id, {
        chassis: form.chassis, inicio: de.toISOString(), fim: ate.toISOString(), tipo: form.tipo,
        responsavel_nome: resp.nome, responsavel_email: resp.email,
        cliente_nome: form.tipo === 'cliente' ? form.cliente_nome.trim() : null, notas: form.notas.trim() || null,
      });
      toast.success(form.id ? 'Reserva atualizada.' : 'Reserva criada.');
      setForm(null);
      await recarregar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAGravar(false);
    }
  }

  async function apagar(r: Reserva) {
    if (!window.confirm('Apagar esta reserva?')) return;
    try {
      await apagarReserva(r.id);
      toast.success('Reserva apagada.');
      setDetalhe(null);
      setForm(null);
      await recarregar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /* ── Seleção de slots (clicar ou arrastar numa linha) ── */
  function slotDoRato(e: React.PointerEvent<HTMLDivElement>): { dia: number; slot: number } {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = Math.max(0, Math.min(alturaTotal - 1, e.clientY - rect.top));
    const dia = Math.floor(y / blocoH);
    const dentro = y - dia * blocoH - DIA_H; // negativo = em cima da faixa do dia
    return { dia, slot: Math.max(0, Math.min(SLOTS_DIA - 1, Math.floor(dentro / vista.slotH))) };
  }
  // Rato: clicar ou arrastar seleciona horas. Toque: só um toque (1 hora) — deslizar o dedo continua a
  // fazer scroll da grelha (o browser cancela o ponteiro e a seleção desaparece).
  function onDown(chassis: string, e: React.PointerEvent<HTMLDivElement>) {
    if (!pode || e.button !== 0) return;
    const { dia, slot } = slotDoRato(e);
    const s = { chassis, dia, a: slot, b: slot };
    selRef.current = s; setSelecao(s);
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const s = selRef.current;
    if (!s || e.pointerType !== 'mouse') return;
    const { dia, slot } = slotDoRato(e);
    // Arrastar para outro dia leva a seleção até ao fim/início do dia inicial.
    const b = dia === s.dia ? slot : dia > s.dia ? SLOTS_DIA - 1 : 0;
    if (b !== s.b) { const n = { ...s, b }; selRef.current = n; setSelecao(n); }
  }
  function onUp() {
    const s = selRef.current;
    selRef.current = null; setSelecao(null);
    if (!s) return;
    const lo = Math.min(s.a, s.b);
    const hi = Math.max(s.a, s.b);
    novaReserva(s.chassis, slotParaData(dias[s.dia], lo), slotParaData(dias[s.dia], hi + 1));
  }

  const navegar = (n: number) => setInicio(d => somaDias(d, n * vista.dias));
  const inicioDeHoje = (nDias: number) => (nDias === 3 ? inicioDoDia(new Date()) : segundaDaSemana(new Date()));
  const irHoje = () => setInicio(inicioDeHoje(vista.dias));
  // Ao mudar de vista (incl. a de 3 dias que o telemóvel usa por omissão), se a janela anterior tinha
  // o dia de hoje, a nova também o tem; se a pessoa estava noutra semana, fica onde estava.
  const diasAntes = useRef(vista.dias);
  useEffect(() => {
    const antes = diasAntes.current;
    diasAntes.current = vista.dias;
    if (antes === vista.dias) return;
    setInicio(prev => {
      const hoje = inicioDoDia(new Date()).getTime();
      return hoje >= prev.getTime() && hoje < somaDias(prev, antes).getTime() ? inicioDeHoje(vista.dias) : prev;
    });
  }, [vista.dias]);
  const titulo = `${dias[0].toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })} – ${dias[dias.length - 1].toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' })}`;


  return (
    <div className="space-y-3 p-3 sm:space-y-4 sm:p-4 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5">
        <div>
          <h1 className="text-lg font-black">Agenda de demos</h1>
          <p className="hidden text-xs text-muted-foreground sm:block">
            Utilizações e empréstimos das demos de {AGENDA_LOCAL}, das {HORA_INI}h às {HORA_INI + SLOTS_DIA}h.
            {pode ? ' Clica ou arrasta (na vertical) em slots livres para reservar; clica numa reserva para ver os detalhes.' : ' Clica numa reserva para ver os detalhes.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span><b className="text-foreground">{viaturas?.length ?? '—'}</b> viaturas</span>
          <span className="inline-flex items-center gap-1"><span className="h-1 w-3 rounded-sm bg-red-500" /><b className="text-foreground">{ocupadasAgora}</b> ocupadas agora</span>
          {(Object.keys(TIPO_RESERVA) as TipoReserva[]).map(t => (
            <span key={t} className="inline-flex items-center gap-1"><span className={cn('h-2.5 w-2.5 rounded-sm', TIPO_RESERVA[t].dot)} />{TIPO_RESERVA[t].label}</span>
          ))}
          <span className="hidden items-center gap-1 sm:inline-flex"><span className="h-2.5 w-2.5 rounded-sm bg-amber-200 dark:bg-amber-500/40" />Fim de semana</span>
        </div>
      </div>

      {erro && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{erro}</div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip(false)} onClick={() => navegar(-1)} aria-label="Anterior"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <button type="button" className={chip(false)} onClick={irHoje}>Hoje</button>
        <button type="button" className={chip(false)} onClick={() => navegar(1)} aria-label="Seguinte"><ChevronRight className="h-3.5 w-3.5" /></button>
        <span className="px-1 text-sm font-bold capitalize">{titulo}</span>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          {VISTAS.map((v, i) => (
            <button key={v.dias} type="button" className={chip(i === vistaIdx)} onClick={() => setVistaIdx(i)}>{v.label}</button>
          ))}
          <div className="relative min-w-[8rem] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Versão ou matrícula" className="h-8 w-full pl-7 text-base sm:w-48 sm:text-xs" />
          </div>
          {pode && (
            <button type="button" className={btnPrimary} disabled={!visiveis.length}
              onClick={() => { const d = new Date(Math.max(Date.now(), inicio.getTime())); d.setMinutes(0, 0, 0); d.setHours(Math.max(HORA_INI, Math.min(d.getHours() + 1, HORA_INI + SLOTS_DIA - 1))); novaReserva(visiveis[0].chassis, d, new Date(d.getTime() + 3_600_000)); }}>
              <CalendarPlus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Nova reserva</span><span className="sm:hidden">Reservar</span>
            </button>
          )}
        </div>
      </div>

      {viaturas === null ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> A carregar…</div>
      ) : visiveis.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q ? 'Nenhuma viatura corresponde à pesquisa.' : `Sem demos de ${AGENDA_LOCAL} no parque.`}
        </div>
      ) : (
        <div ref={scrollRef} className="overflow-auto rounded-lg border bg-card" style={{ maxHeight: `calc(100dvh - ${isMobile ? 200 : 230}px)`, minHeight: 320 }}>
          <div style={{ minWidth: HORAS_W + visiveis.length * COL_MIN }}>
            {/* Cabeçalho: uma coluna por viatura */}
            <div className="sticky top-0 z-20 flex border-b bg-card">
              <div className="sticky left-0 z-30 shrink-0 border-r bg-card" style={{ width: HORAS_W }} />
              {visiveis.map(v => {
                const ocupada = (porViatura.get(v.chassis) ?? []).some(r => ativaEm(r, now));
                return (
                  <div key={v.chassis} className={cn('min-w-0 flex-1 border-r border-t-[3px] px-0.5 pb-1.5 pt-1 text-center last:border-r-0', ocupada ? 'border-t-red-500' : 'border-t-emerald-500')}
                    style={{ minWidth: COL_MIN }}
                    title={`${tituloViatura(v)} · ${v.matricula ? formatMatricula(v.matricula) : 'sem matrícula'} · ${ocupada ? 'ocupada agora' : 'livre agora'}`}>
                    <div className="whitespace-nowrap font-mono text-[10px] font-bold tracking-tighter">{v.matricula ? formatMatricula(v.matricula) : '—'}</div>
                    <div className="truncate text-[10px] leading-tight text-muted-foreground">{versaoViatura(v)}</div>
                  </div>
                );
              })}
            </div>

            {/* Corpo: horas à esquerda e uma coluna por viatura */}
            <div className="relative flex" style={{ height: alturaTotal }}>
              <div className="sticky left-0 z-10 shrink-0 border-r bg-card" style={{ width: HORAS_W }}>
                {dias.map((d, i) => {
                  const fds = isFimDeSemana(d);
                  return (
                    <div key={i} className={cn('border-b-2 border-border', fds && 'bg-amber-100 dark:bg-amber-500/20')} style={{ height: blocoH }}>
                      <div className={cn('whitespace-nowrap px-1 font-bold sm:px-1.5', isMobile ? 'text-[10px]' : 'text-[11px]', fds && 'text-amber-800 dark:text-amber-200', i === hojeIdx && 'text-primary')}
                        style={{ height: DIA_H, lineHeight: `${DIA_H}px` }}>
                        {DIAS_SEMANA[d.getDay()]} {d.getDate()}/{d.getMonth() + 1}
                      </div>
                      {Array.from({ length: SLOTS_DIA }, (_, h) => (
                        <div key={h} className="border-t border-border/60 pr-1 text-right text-[9px] sm:pr-1.5 leading-none text-muted-foreground" style={{ height: vista.slotH, paddingTop: 2 }}>
                          {vista.slotH >= 18 || h % 2 === 0 ? `${HORA_INI + h}h` : ''}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>

              {/* Fundo comum: faixa do dia, fins de semana e linhas de hora */}
              <div className="pointer-events-none absolute inset-y-0 right-0" style={{ left: HORAS_W }}>
                {dias.map((d, i) => (
                  <div key={i} className={cn('absolute inset-x-0 border-b-2 border-border', isFimDeSemana(d) && 'bg-amber-100/60 dark:bg-amber-500/10')}
                    style={{ top: i * blocoH, height: blocoH }}>
                    <div className={cn('border-b', isFimDeSemana(d) ? 'bg-amber-100 dark:bg-amber-500/20' : 'bg-muted/50', i === hojeIdx && 'bg-primary/10')} style={{ height: DIA_H }} />
                    <div style={{ height: SLOTS_DIA * vista.slotH, backgroundImage: `repeating-linear-gradient(to bottom, hsl(var(--border) / 0.6) 0 1px, transparent 1px ${vista.slotH}px)` }} />
                  </div>
                ))}
              </div>

              {visiveis.map(v => {
                const rs = porViatura.get(v.chassis) ?? [];
                return (
                  <div
                    key={v.chassis}
                    className={cn('relative min-w-0 flex-1 touch-pan-x touch-pan-y select-none border-r last:border-r-0', pode && 'cursor-cell')}
                    style={{ minWidth: COL_MIN }}
                    onPointerDown={e => onDown(v.chassis, e)}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={() => { selRef.current = null; setSelecao(null); }}
                  >
                    {selecao?.chassis === v.chassis && (
                      <div className="pointer-events-none absolute inset-x-1 rounded bg-primary/25 ring-1 ring-primary"
                        style={{ top: yHora(selecao.dia, Math.min(selecao.a, selecao.b)), height: (Math.abs(selecao.b - selecao.a) + 1) * vista.slotH }} />
                    )}
                    {rs.flatMap(r => segmentos(new Date(r.inicio), new Date(r.fim), dias).map(s => {
                      const top = yHora(s.dia, s.de);
                      const height = Math.max(4, (s.ate - s.de) * vista.slotH);
                      const quem = r.tipo === 'cliente' ? r.cliente_nome ?? '' : r.responsavel_nome;
                      return (
                        <button
                          key={`${r.id}-${s.dia}`}
                          type="button"
                          className={cn('absolute inset-x-1 z-[1] overflow-hidden px-1 py-0.5 text-left text-[10px] font-semibold leading-tight shadow-sm', TIPO_RESERVA[r.tipo].bar,
                            s.primeiro ? 'rounded-t' : 'border-t-2 border-dashed border-white/70', s.ultimo ? 'rounded-b' : 'border-b-2 border-dashed border-white/70')}
                          style={{ top, height }}
                          title={`${fmtDiaHora(new Date(r.inicio))} → ${fmtDiaHora(new Date(r.fim))} · ${r.responsavel_nome}${r.cliente_nome ? ` · ${r.cliente_nome}` : ''}`}
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => setDetalhe(r)}
                        >
                          {height >= 14 && <span className="line-clamp-3 break-words">{quem}</span>}
                        </button>
                      );
                    }))}
                  </div>
                );
              })}

              {yAgora !== null && (
                <div className="pointer-events-none absolute right-0 z-[2] h-0.5 bg-red-500" style={{ top: yAgora, left: HORAS_W }} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Detalhes de uma reserva */}
      <Dialog open={!!detalhe} onOpenChange={o => { if (!o) setDetalhe(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {detalhe && (() => {
            const v = viaturaDe.get(detalhe.chassis);
            const de = new Date(detalhe.inicio);
            const ate = new Date(detalhe.fim);
            const Icone = detalhe.tipo === 'cliente' ? User : Users;
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <span className={cn('h-3 w-3 rounded-sm', TIPO_RESERVA[detalhe.tipo].dot)} />
                    {tituloViatura(v)}
                  </DialogTitle>
                  <DialogDescription className="font-mono">{v?.matricula ? formatMatricula(v.matricula) : detalhe.chassis}</DialogDescription>
                </DialogHeader>
                <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Tipo</dt>
                  <dd className="flex items-center gap-1.5 font-semibold"><Icone className="h-3.5 w-3.5" />{TIPO_RESERVA[detalhe.tipo].label}</dd>
                  <dt className="text-muted-foreground">Início</dt>
                  <dd className="font-semibold">{de.toLocaleString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>
                  <dt className="text-muted-foreground">Fim</dt>
                  <dd className="font-semibold">{ate.toLocaleString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>
                  <dt className="text-muted-foreground">Duração</dt>
                  <dd>{duracao(de, ate)}</dd>
                  <dt className="text-muted-foreground">Responsável</dt>
                  <dd className="font-semibold">{detalhe.responsavel_nome}</dd>
                  {detalhe.tipo === 'cliente' && (<>
                    <dt className="text-muted-foreground">Cliente</dt>
                    <dd className="font-semibold">{detalhe.cliente_nome}</dd>
                  </>)}
                  {detalhe.notas && (<>
                    <dt className="text-muted-foreground">Notas</dt>
                    <dd className="whitespace-pre-wrap">{detalhe.notas}</dd>
                  </>)}
                </dl>
                <p className="text-[10px] text-muted-foreground">
                  Criada por {detalhe.created_by || '—'} em {new Date(detalhe.created_at).toLocaleString('pt-PT')}
                  {detalhe.updated_at !== detalhe.created_at && ` · alterada por ${detalhe.updated_by || '—'} em ${new Date(detalhe.updated_at).toLocaleString('pt-PT')}`}
                </p>
                {pode && (
                  <DialogFooter className="gap-2 sm:gap-2">
                    <button type="button" className={cn(btnSecondary, 'text-destructive')} onClick={() => apagar(detalhe)}><Trash2 className="h-3.5 w-3.5" /> Apagar</button>
                    <button type="button" className={btnPrimary} onClick={() => editar(detalhe)}><Pencil className="h-3.5 w-3.5" /> Editar</button>
                  </DialogFooter>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Criar / editar */}
      <Dialog open={!!form} onOpenChange={o => { if (!o && !aGravar) setForm(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {form && (
            <>
              <DialogHeader>
                <DialogTitle>{form.id ? 'Editar reserva' : 'Nova reserva'}</DialogTitle>
                <DialogDescription>A viatura fica ocupada entre o início e o fim; não pode haver reservas sobrepostas.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="ag-viatura" className="text-xs">Viatura</Label>
                  <select id="ag-viatura" className="h-10 w-full rounded-md border border-input bg-background px-2 text-base sm:h-9 sm:text-sm"
                    value={form.chassis} onChange={e => setForm({ ...form, chassis: e.target.value })}>
                    {(viaturas ?? []).map(v => (
                      <option key={v.chassis} value={v.chassis}>{tituloViatura(v)} · {v.matricula ? formatMatricula(v.matricula) : 'sem matrícula'}</option>
                    ))}
                    {!viaturaDe.has(form.chassis) && <option value={form.chassis}>{form.chassis} (fora do parque)</option>}
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="ag-inicio" className="text-xs">Início</Label>
                    <Input id="ag-inicio" type="datetime-local" step={900} value={form.inicio} className="text-base sm:text-sm"
                      onChange={e => setForm({ ...form, inicio: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ag-fim" className="text-xs">Fim</Label>
                    <Input id="ag-fim" type="datetime-local" step={900} value={form.fim} className="text-base sm:text-sm"
                      onChange={e => setForm({ ...form, fim: e.target.value })} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ag-resp" className="text-xs">Responsável</Label>
                  <select id="ag-resp" className="h-10 w-full rounded-md border border-input bg-background px-2 text-base sm:h-9 sm:text-sm"
                    value={form.responsavel} onChange={e => setForm({ ...form, responsavel: e.target.value })}>
                    {opcoesResp.map(r => <option key={respKey(r)} value={respKey(r)}>{r.nome}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-xs font-medium">Utilização</span>
                  <div className="flex gap-2">
                    {(Object.keys(TIPO_RESERVA) as TipoReserva[]).map(t => (
                      <button key={t} type="button" className={chip(form.tipo === t)} onClick={() => setForm({ ...form, tipo: t })}>{TIPO_RESERVA[t].label}</button>
                    ))}
                  </div>
                </div>
                {form.tipo === 'cliente' && (
                  <div className="space-y-1">
                    <Label htmlFor="ag-cliente" className="text-xs">Nome do cliente</Label>
                    <Input id="ag-cliente" value={form.cliente_nome} autoFocus className="text-base sm:text-sm"
                      onChange={e => setForm({ ...form, cliente_nome: e.target.value })} />
                  </div>
                )}
                <div className="space-y-1">
                  <Label htmlFor="ag-notas" className="text-xs">Notas</Label>
                  <Textarea id="ag-notas" rows={2} value={form.notas} className="text-base sm:text-sm"
                    onChange={e => setForm({ ...form, notas: e.target.value })} />
                </div>
              </div>
              <DialogFooter className="gap-2 sm:gap-2">
                {form.id && (
                  <button type="button" className={cn(btnSecondary, 'mr-auto text-destructive')} disabled={aGravar}
                    onClick={() => { const r = reservas.find(x => x.id === form.id); if (r) void apagar(r); }}>
                    <Trash2 className="h-3.5 w-3.5" /> Apagar
                  </button>
                )}
                <button type="button" className={btnSecondary} disabled={aGravar} onClick={() => setForm(null)}>Cancelar</button>
                <button type="button" className={btnPrimary} disabled={aGravar} onClick={() => void gravar()}>
                  {aGravar && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Gravar
                </button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* Responsável guardado na reserva em edição (pode já não estar na lista de utilizadores). */
function detalheResp(form: Form, reservas: Reserva[]): Responsavel | null {
  if (!form.id) return null;
  const r = reservas.find(x => x.id === form.id);
  return r ? { nome: r.responsavel_nome, email: r.responsavel_email } : null;
}
