import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Car, Check, Plus, UserCog, CalendarPlus, ChevronLeft, ChevronRight, CornerDownLeft, Loader2, MoveHorizontal, Pencil, Search, Trash2, User, UserX, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/App';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { DemosHeader } from '@/components/demos/DemosNav';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { btnPrimary, btnSecondary, chip } from '@/lib/chip';
import { cn } from '@/lib/utils';
import { formatMatricula } from '@/lib/viaturaFormat';
import { nomeCurto } from '@/lib/nome';
import {
  AGENDA_LOCAL, HORA_INI, SLOTS_DIA, TIPO_RESERVA, analisarConflitos, apagarReserva, ativaEm, carregarReservas, carregarReservasViatura, carregarResponsaveis, fimMs,
  adicionarPessoaAgenda, carregarPessoasAgenda, carregarUtilizadores, carregarViaturasAgenda, removerPessoaAgenda, chavePessoa, chaveResponsavel, devolverViatura, duracao, estadoParque, fmtDiaHora, fmtHora,
  gravarReserva, horaNoDia, isFimDeSemana, paraInputLocal, passarViatura, pessoasDaAgenda, quartoDeHora, segmentos,
  segundaDaSemana, slotParaData, somaDias, inicioDoDia,
  type Analise, type Reserva, type ReservaInput, type Responsavel, type TipoReserva, type ViaturaAgenda,
} from '@/lib/agenda';

/* ── Tab Agenda (Vendas VN) ───────────────────────────────────────────────────
 * Quem tem que demo de Aveiro, e quando. No topo, o estado de agora: viaturas
 * livres e pessoas da agenda sem carro (clicar num deles começa a reserva). A lista
 * de pessoas da agenda é gerida só pelo administrador (menu "Pessoas da agenda").
 * A grelha mostra uma linha por viatura ou uma linha por pessoa e, no topo, os dias
 * (fins de semana realçados) com slots de 1 hora das 9h às 19h. Clicar (ou arrastar)
 * em slots livres cria uma reserva; clicar numa reserva mostra os detalhes e deixa
 * passar a viatura a um colega ou devolvê-la. As setas nas pontas de cada bloco
 * arrastam o início e o fim (ao quarto de hora). O fim é opcional: sem ele, o bloco
 * vai até à marcação seguinte da viatura. Antes de gravar, a app procura marcações
 * no mesmo período e pede para corrigir ou aceitar o período livre que sobra.
 * Ver src/lib/agenda.ts.
 * ──────────────────────────────────────────────────────────────────────────── */

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const VISTAS = [
  { dias: 3, slotW: 40, label: '3 dias' },
  { dias: 7, slotW: 22, label: 'Semana' },
  { dias: 14, slotW: 13, label: '2 semanas' },
] as const;
// Coluna das viaturas à esquerda (matrícula + versão) e altura de cada linha (px).
const MEDIDAS = { desktop: { nomeW: 118, rowH: 40 }, mobile: { nomeW: 92, rowH: 44 } };
const SLOT_W_TOQUE = 30; // no telemóvel cada hora tem pelo menos isto de largura (alvo de toque)

interface Form {
  id: string | null;
  chassis: string;
  inicio: string; // datetime-local
  fim: string;
  semFim: boolean; // empréstimo/utilização sem data de fim
  tipo: TipoReserva;
  responsavel: string; // email ou "nome:<nome>" quando não há email
  cliente_nome: string;
  notas: string;
}

interface Selecao { linha: string; dia: number; a: number; b: number }
interface Troca { reserva: Reserva; para: string; momento: string }
/* Marcações encontradas no período a gravar: corrigir ou aceitar. */
interface Conflito { id: string | null; input: ReservaInput; analise: Analise }
/* Arrasto de uma ponta de um bloco (início ou fim). */
interface Ajuste { id: string; lado: 'ini' | 'fim'; t: Date }
type Modo = 'viaturas' | 'pessoas';

/* Uma linha da grelha: uma viatura ou uma pessoa. */
interface Linha {
  key: string;
  titulo: string;
  sub: string;
  mono: boolean;
  estado: 'ocupada' | 'livre' | 'com' | 'sem';
  tooltip: string;
  reservas: Reserva[];
  criar: (de: Date, ate: Date) => void;
}

const respKey = (r: Responsavel) => r.email ?? `nome:${r.nome}`;
const matriculaDe = (v: ViaturaAgenda | undefined, chassis: string) => (v?.matricula ? formatMatricula(v.matricula) : v ? 'sem matrícula' : chassis);
const JANELA_ESTADO_DIAS = 14; // o painel de agora olha 14 dias para trás (desde quando) e para a frente (próximas)
const tituloViatura = (v: ViaturaAgenda | undefined) => (v ? [v.modelo, v.versao].filter(Boolean).join(' ') || 'Sem modelo' : 'Viatura');
/* Nome da linha: só a versão (a matrícula, por cima, já identifica a viatura). */
const versaoViatura = (v: ViaturaAgenda) => v.versao?.trim() || v.modelo?.trim() || '—';
const QUARTO_MS = 15 * 60_000;
const fmtFim = (r: Reserva) => {
  if (r.fim) return fmtDiaHora(new Date(r.fim));
  const f = fimMs(r);
  return Number.isFinite(f) ? `sem fim (até ${fmtDiaHora(new Date(f))})` : 'sem fim';
};
/* Formulário a partir dos dados de uma reserva (para editar ou corrigir). */
function formDe(id: string | null, r: ReservaInput): Form {
  return {
    id, chassis: r.chassis, inicio: paraInputLocal(new Date(r.inicio)),
    fim: r.fim ? paraInputLocal(new Date(r.fim)) : paraInputLocal(new Date(Date.parse(r.inicio) + 3_600_000)), semFim: !r.fim,
    tipo: r.tipo, responsavel: r.responsavel_email ?? `nome:${r.responsavel_nome}`,
    cliente_nome: r.cliente_nome ?? '', notas: r.notas ?? '',
  };
}
const inputDe = (r: Reserva): ReservaInput => ({
  chassis: r.chassis, inicio: r.inicio, fim: r.fim, tipo: r.tipo, responsavel_nome: r.responsavel_nome,
  responsavel_email: r.responsavel_email, cliente_nome: r.cliente_nome, notas: r.notas,
});

export default function AgendaPage() {
  const { session } = useAuth();
  const { canEdit, me, effectiveEmail, isAdmin } = usePermissions();
  const pode = canEdit('agenda');
  const email = (effectiveEmail ?? session?.user.email ?? '').toLowerCase();

  const isMobile = useIsMobile();
  const { nomeW: NOME_W, rowH: ROW_H } = isMobile ? MEDIDAS.mobile : MEDIDAS.desktop;
  // No telemóvel abre em 3 dias (até a pessoa escolher outra vista).
  const [vistaEscolhida, setVistaIdx] = useState<number | null>(null);
  const vistaIdx = vistaEscolhida ?? (isMobile ? 0 : 1);
  const v0 = VISTAS[vistaIdx];
  const vista = { ...v0, slotW: isMobile ? Math.max(v0.slotW, SLOT_W_TOQUE) : v0.slotW };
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
  const [modo, setModo] = useState<Modo>('viaturas');
  const [lista, setLista] = useState<Responsavel[]>([]); // pessoas da agenda (agenda_pessoas)
  const [gerirPessoas, setGerirPessoas] = useState(false);
  const [proximas, setProximas] = useState<Reserva[]>([]); // à volta de agora, para o painel de estado
  const [troca, setTroca] = useState<Troca | null>(null);
  const [conflito, setConflito] = useState<Conflito | null>(null);
  const [ajuste, setAjuste] = useState<Ajuste | null>(null);
  const ajusteRef = useRef<(Ajuste & { reserva: Reserva; linha: HTMLElement; mexeu: boolean }) | null>(null);
  const semCliqueRef = useRef(false); // o clique que vem no fim de um arrasto não abre os detalhes
  const selRef = useRef<Selecao | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const dias = useMemo(() => Array.from({ length: vista.dias }, (_, i) => somaDias(inicio, i)), [inicio, vista.dias]);
  const fimJanela = useMemo(() => somaDias(inicio, vista.dias), [inicio, vista.dias]);
  const diaW = SLOTS_DIA * vista.slotW; // largura de um dia
  const larguraTotal = diaW * vista.dias;
  const xHora = (dia: number, horas: number) => dia * diaW + horas * vista.slotW;

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    carregarViaturasAgenda().then(setViaturas).catch((e: { code?: string; message?: string }) => {
      setViaturas([]);
      setErro(e?.code === 'PGRST202' || e?.code === '42883'
        ? 'A agenda ainda não existe na base de dados (migração por aplicar).'
        : e?.message ?? 'Erro ao carregar as viaturas.');
    });
    carregarResponsaveis().then(setResponsaveis).catch(() => setResponsaveis([]));
    carregarPessoasAgenda().then(setLista).catch(() => setLista([]));
  }, []);

  const recarregar = useCallback(async () => {
    try {
      const t = new Date();
      const [rs, ps] = await Promise.all([
        carregarReservas(inicio, fimJanela),
        carregarReservas(somaDias(t, -JANELA_ESTADO_DIAS), somaDias(t, JANELA_ESTADO_DIAS + 1)),
      ]);
      setReservas(rs);
      setProximas(ps);
      setNow(t);
    }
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
    el.scrollLeft = i > 0 ? i * diaW : 0;
  }, [viaturas, dias, diaW]);

  const viaturaDe = useMemo(() => new Map((viaturas ?? []).map(v => [v.chassis, v])), [viaturas]);
  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/-/g, '');
    if (!viaturas) return [];
    if (!t || modo === 'pessoas') return viaturas;
    return viaturas.filter(v => `${v.modelo ?? ''} ${v.versao ?? ''} ${v.matricula ?? ''}`.toLowerCase().replace(/-/g, '').includes(t));
  }, [viaturas, q, modo]);

  const porViatura = useMemo(() => {
    const m = new Map<string, Reserva[]>();
    for (const r of reservas) { if (!m.has(r.chassis)) m.set(r.chassis, []); m.get(r.chassis)!.push(r); }
    return m;
  }, [reservas]);
  const porPessoa = useMemo(() => {
    const m = new Map<string, Reserva[]>();
    for (const r of reservas) { const k = chaveResponsavel(r); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
    return m;
  }, [reservas]);
  // Equipa VN (ou todos os do local) e quem tiver reservas na janela.
  const pessoas = useMemo(() => pessoasDaAgenda(lista, reservas), [lista, reservas]);
  const estado = useMemo(() => estadoParque(viaturas ?? [], proximas, lista, now), [viaturas, proximas, lista, now]);
  const hojeIdx = dias.findIndex(d => d.getTime() === inicioDoDia(now).getTime());
  const horaAgora = horaNoDia(now);
  const xAgora = hojeIdx >= 0 && horaAgora !== null ? xHora(hojeIdx, horaAgora) : null;

  /* ── Formulário ── */
  const eu = useMemo<Responsavel>(() => ({ nome: nomeCurto(me?.nome, email) || email, email: email || null }), [me, email]);
  // Responsáveis possíveis: as pessoas da agenda; sem lista definida, os utilizadores do local (e eu).
  const opcoesResp = useMemo(() => {
    const l = lista.length ? [...lista] : [...responsaveis];
    if (!lista.length && eu.email && !l.some(r => r.email === eu.email)) l.unshift(eu);
    if (form) {
      const atual = detalheResp(form, reservas);
      if (atual && !l.some(r => respKey(r) === respKey(atual))) l.push(atual);
    }
    return l;
  }, [lista, responsaveis, eu, form, reservas]);

  function novaReserva(chassis: string, de: Date, ate: Date, escolhido?: Responsavel) {
    if (!pode) return;
    // Por omissão eu, se estiver entre os responsáveis possíveis; senão o primeiro.
    const resp = escolhido ?? (opcoesResp.find(r => respKey(r) === respKey(eu)) ?? opcoesResp[0] ?? eu);
    setForm({
      id: null, chassis, inicio: paraInputLocal(de), fim: paraInputLocal(ate), semFim: false, tipo: 'interno',
      responsavel: respKey(resp), cliente_nome: '', notas: '',
    });
  }

  /* Primeira viatura sem reservas em [de, ate) (pelas reservas carregadas), senão a primeira. */
  function viaturaLivre(de: Date, ate: Date): string | null {
    const todas = [...reservas, ...proximas];
    const livre = (viaturas ?? []).find(v => !todas.some(r => r.chassis === v.chassis && Date.parse(r.inicio) < ate.getTime() && fimMs(r) > de.getTime()));
    return (livre ?? viaturas?.[0])?.chassis ?? null;
  }

  /* Do painel de agora: daqui (quarto de hora) até ao fim do dia seguinte. */
  function reservarJa(chassis: string | null, resp?: Responsavel) {
    const de = quartoDeHora(new Date());
    const ate = slotParaData(somaDias(de, 1), SLOTS_DIA);
    const c = chassis ?? viaturaLivre(de, ate);
    if (c) novaReserva(c, de, ate, resp);
  }

  const linhas: Linha[] = (() => {
    if (modo === 'viaturas') {
      return visiveis.map(v => {
        const ocupada = (porViatura.get(v.chassis) ?? []).some(r => ativaEm(r, now)) || proximas.some(r => r.chassis === v.chassis && ativaEm(r, now));
        return {
          key: v.chassis, titulo: v.matricula ? formatMatricula(v.matricula) : '—', sub: versaoViatura(v), mono: true,
          estado: ocupada ? 'ocupada' : 'livre',
          tooltip: `${tituloViatura(v)} · ${matriculaDe(v, v.chassis)} · ${ocupada ? 'ocupada agora' : 'livre agora'}`,
          reservas: porViatura.get(v.chassis) ?? [],
          criar: (de: Date, ate: Date) => novaReserva(v.chassis, de, ate),
        };
      });
    }
    const t = q.trim().toLowerCase();
    const com = new Map(estado.comCarro.map(c => [chavePessoa(c.pessoa), c.reserva]));
    return pessoas.filter(p => !t || p.nome.toLowerCase().includes(t)).map(p => {
      const k = chavePessoa(p);
      const atual = com.get(k) ?? proximas.find(r => r.tipo === 'interno' && chaveResponsavel(r) === k && ativaEm(r, now));
      const carro = atual ? matriculaDe(viaturaDe.get(atual.chassis), atual.chassis) : null;
      return {
        key: k, titulo: p.nome, sub: carro ?? 'sem carro', mono: false,
        estado: atual ? 'com' : 'sem',
        tooltip: `${p.nome} · ${carro ? `com ${carro}` : 'sem carro agora'}`,
        reservas: porPessoa.get(k) ?? [],
        criar: (de: Date, ate: Date) => { const c = viaturaLivre(de, ate); if (c) novaReserva(c, de, ate, p); },
      };
    });
  })();
  const linhaDe = new Map(linhas.map(l => [l.key, l]));

  function editar(r: Reserva) {
    setDetalhe(null);
    setForm(formDe(r.id, inputDe(r)));
  }

  async function gravar() {
    if (!form) return;
    const de = new Date(form.inicio);
    const ate = form.semFim ? null : new Date(form.fim);
    if (Number.isNaN(de.getTime()) || (ate && Number.isNaN(ate.getTime()))) { toast.error(form.semFim ? 'Indica o início.' : 'Indica o início e o fim.'); return; }
    if (ate && ate <= de) { toast.error('O fim tem de ser depois do início.'); return; }
    if (form.tipo === 'cliente' && !form.cliente_nome.trim()) { toast.error('Indica o nome do cliente.'); return; }
    const resp = opcoesResp.find(r => respKey(r) === form.responsavel);
    if (!resp) { toast.error('Escolhe o responsável.'); return; }
    await verificarEGravar(form.id, {
      chassis: form.chassis, inicio: de.toISOString(), fim: ate ? ate.toISOString() : null, tipo: form.tipo,
      responsavel_nome: resp.nome, responsavel_email: resp.email,
      cliente_nome: form.tipo === 'cliente' ? form.cliente_nome.trim() : null, notas: form.notas.trim() || null,
    });
  }

  /* Procura marcações no mesmo período antes de gravar; havendo, mostra-as e pede para corrigir ou aceitar. */
  async function verificarEGravar(id: string | null, input: ReservaInput) {
    setAGravar(true);
    try {
      const de = new Date(input.inicio);
      const ate = input.fim ? new Date(input.fim) : null;
      // Numa alteração, desde o início antigo: uma reserva sem fim cortada pela antiga pode passar a ir mais longe.
      const orig = id ? [...reservas, ...proximas].find(r => r.id === id) : undefined;
      const desde = orig && Date.parse(orig.inicio) < de.getTime() ? new Date(orig.inicio) : de;
      const rs = await carregarReservasViatura(input.chassis, desde, ate);
      const analise = analisarConflitos({ chassis: input.chassis, inicio: de, fim: ate }, rs, id);
      if (analise.bloqueios.length || analise.cortadas.length || analise.limite) {
        setForm(null);
        setConflito({ id, input, analise });
        return;
      }
      await gravarFinal(id, input);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAGravar(false);
    }
  }

  async function gravarFinal(id: string | null, input: ReservaInput) {
    await gravarReserva(id, input);
    toast.success(id ? 'Reserva atualizada.' : 'Reserva criada.');
    setForm(null);
    setConflito(null);
    await recarregar();
  }

  async function aceitarConflito() {
    if (!conflito) return;
    const { id, input, analise } = conflito;
    const final = analise.bloqueios.length
      ? (analise.sugestao ? { ...input, inicio: analise.sugestao.inicio.toISOString(), fim: analise.sugestao.fim?.toISOString() ?? null } : null)
      : input;
    if (!final) return;
    setAGravar(true);
    try { await gravarFinal(id, final); }
    catch (e) { toast.error((e as Error).message); }
    finally { setAGravar(false); }
  }

  function corrigirConflito() {
    if (!conflito) return;
    setForm(formDe(conflito.id, conflito.input));
    setConflito(null);
  }

  /* ── Setas nas pontas dos blocos: arrastar o início ou o fim ── */
  function tempoNoX(linha: HTMLElement, clientX: number): Date {
    const x = Math.max(0, Math.min(larguraTotal, clientX - linha.getBoundingClientRect().left));
    const dia = Math.min(dias.length - 1, Math.floor(x / diaW));
    const horas = Math.round(Math.max(0, Math.min(SLOTS_DIA, (x - dia * diaW) / vista.slotW)) * 4) / 4;
    return new Date(slotParaData(dias[dia], 0).getTime() + horas * 3_600_000);
  }
  function onAjusteDown(r: Reserva, lado: Ajuste['lado'], e: React.PointerEvent<HTMLElement>) {
    if (!pode || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const linha = e.currentTarget.closest<HTMLElement>('[data-linha]');
    if (!linha) return;
    const f = fimMs(r);
    const t = lado === 'ini' ? new Date(r.inicio) : new Date(Number.isFinite(f) ? f : Date.parse(r.inicio) + 3_600_000);
    ajusteRef.current = { id: r.id, lado, t, reserva: r, linha, mexeu: false };
    setAjuste({ id: r.id, lado, t });
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onAjusteMove(e: React.PointerEvent<HTMLElement>) {
    const a = ajusteRef.current;
    if (!a) return;
    let t = tempoNoX(a.linha, e.clientX).getTime();
    const ini = Date.parse(a.reserva.inicio);
    const f = fimMs(a.reserva);
    if (a.lado === 'ini' && Number.isFinite(f)) t = Math.min(t, f - QUARTO_MS);
    if (a.lado === 'fim') t = Math.max(t, ini + QUARTO_MS);
    if (t === a.t.getTime()) return;
    ajusteRef.current = { ...a, t: new Date(t), mexeu: true };
    setAjuste({ id: a.id, lado: a.lado, t: new Date(t) });
  }
  function onAjusteUp() {
    const a = ajusteRef.current;
    ajusteRef.current = null;
    setAjuste(null);
    if (!a || !a.mexeu) return;
    semCliqueRef.current = true;
    setTimeout(() => { semCliqueRef.current = false; }, 0);
    const r = a.reserva;
    const antes = a.lado === 'ini' ? Date.parse(r.inicio) : r.fim ? Date.parse(r.fim) : null;
    if (antes === a.t.getTime()) return;
    void verificarEGravar(r.id, { ...inputDe(r), ...(a.lado === 'ini' ? { inicio: a.t.toISOString() } : { fim: a.t.toISOString() }) });
  }
  function onAjusteCancel() { ajusteRef.current = null; setAjuste(null); }
  /* A reserva como está a ser arrastada (pré-visualização). */
  const comAjuste = (r: Reserva): Reserva => {
    if (ajuste?.id !== r.id) return r;
    const t = ajuste.t.toISOString();
    return ajuste.lado === 'ini' ? { ...r, inicio: t } : { ...r, fim: t, fim_efetivo: t };
  };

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

  /* ── Trocas e devoluções ── */
  const semCarroKeys = useMemo(() => new Set(estado.semCarro.map(x => chavePessoa(x.pessoa))), [estado]);
  // Quem não tem carro primeiro (é para quem a viatura normalmente vai), depois os restantes.
  const opcoesTroca = useMemo(() => {
    if (!troca) return [];
    const atual = chaveResponsavel(troca.reserva);
    const l = opcoesResp.filter(p => chavePessoa(p) !== atual);
    return [...l.filter(p => semCarroKeys.has(chavePessoa(p))), ...l.filter(p => !semCarroKeys.has(chavePessoa(p)))];
  }, [troca, opcoesResp, semCarroKeys]);

  function abrirTroca(r: Reserva) {
    const ini = Date.parse(r.inicio);
    const fim = fimMs(r);
    let m = quartoDeHora(now).getTime();
    if (m <= ini) m = Math.min(ini + 15 * 60_000, fim - 60_000);
    setDetalhe(null);
    setTroca({ reserva: r, para: '', momento: paraInputLocal(new Date(m)) });
  }

  async function confirmarTroca() {
    if (!troca) return;
    const para = opcoesTroca.find(p => respKey(p) === troca.para);
    const m = new Date(troca.momento);
    if (!para) { toast.error('Escolhe o colega.'); return; }
    if (Number.isNaN(m.getTime())) { toast.error('Indica o momento da troca.'); return; }
    setAGravar(true);
    try {
      await passarViatura(troca.reserva.id, m, para);
      toast.success(`Viatura passada a ${para.nome}.`);
      setTroca(null);
      await recarregar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAGravar(false);
    }
  }

  async function devolver(r: Reserva) {
    const m = new Date(Math.max(Date.parse(r.inicio) + 60_000, Date.now()));
    m.setSeconds(0, 0);
    if (!window.confirm(`Devolver ${matriculaDe(viaturaDe.get(r.chassis), r.chassis)} agora (${fmtHora(m)})? A viatura fica livre.`)) return;
    try {
      await devolverViatura(r.id, m);
      toast.success('Viatura devolvida.');
      setDetalhe(null);
      await recarregar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /* ── Seleção de slots (clicar ou arrastar numa linha) ── */
  function slotDoRato(e: React.PointerEvent<HTMLDivElement>): { dia: number; slot: number } {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(larguraTotal - 1, e.clientX - rect.left));
    const dia = Math.floor(x / diaW);
    return { dia, slot: Math.max(0, Math.min(SLOTS_DIA - 1, Math.floor((x - dia * diaW) / vista.slotW))) };
  }
  // Rato: clicar ou arrastar seleciona horas. Toque: só um toque (1 hora) — deslizar o dedo continua a
  // fazer scroll da grelha (o browser cancela o ponteiro e a seleção desaparece).
  function onDown(linha: string, e: React.PointerEvent<HTMLDivElement>) {
    if (!pode || e.button !== 0) return;
    const { dia, slot } = slotDoRato(e);
    const s = { linha, dia, a: slot, b: slot };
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
    linhaDe.get(s.linha)?.criar(slotParaData(dias[s.dia], lo), slotParaData(dias[s.dia], hi + 1));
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
    <div className="min-w-0 space-y-3">
      {/* Cabeçalho comum às vistas Parque | Agenda | Vendidas (ver DemosNav). */}
      <DemosHeader atual="agenda" acoes={pode && (
        <button type="button" className={btnPrimary} disabled={!viaturas?.length} aria-label="Nova reserva" title="Nova reserva"
          onClick={() => { const d = new Date(Math.max(Date.now(), inicio.getTime())); d.setMinutes(0, 0, 0); d.setHours(Math.max(HORA_INI, Math.min(d.getHours() + 1, HORA_INI + SLOTS_DIA - 1))); const ate = new Date(d.getTime() + 3_600_000); const c = viaturaLivre(d, ate); if (c) novaReserva(c, d, ate); }}>
          <CalendarPlus className="h-3.5 w-3.5" /><span className="hidden sm:inline"> Nova reserva</span>
        </button>
      )} />

      {erro && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{erro}</div>
      )}


      {viaturas !== null && viaturas.length > 0 && (
        <PainelAgora key={isMobile ? 'm' : 'd'} recolhido={isMobile} estado={estado} pode={pode} viaturaDe={viaturaDe} now={now} semLista={!lista.length} isAdmin={isAdmin} onGerir={() => setGerirPessoas(true)}
          onViatura={c => reservarJa(c)} onPessoa={p => reservarJa(null, p)}
          onReserva={setDetalhe} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border">
          {([['viaturas', 'Viaturas', Car], ['pessoas', 'Pessoas', Users]] as const).map(([m, label, Icone]) => (
            <button key={m} type="button" onClick={() => setModo(m)}
              className={cn('inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold', modo === m ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
              <Icone className="h-3.5 w-3.5" />{label}
            </button>
          ))}
        </div>
        <button type="button" className={chip(false)} onClick={() => navegar(-1)} aria-label="Anterior"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <button type="button" className={chip(false)} onClick={irHoje}>Hoje</button>
        <button type="button" className={chip(false)} onClick={() => navegar(1)} aria-label="Seguinte"><ChevronRight className="h-3.5 w-3.5" /></button>
        <span className="px-1 text-sm font-bold capitalize">{titulo}</span>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          {VISTAS.map((v, i) => (
            <button key={v.dias} type="button" className={chip(i === vistaIdx)} onClick={() => setVistaIdx(i)}>{v.label}</button>
          ))}
          {isAdmin && (
            <button type="button" className={cn(chip(false), 'inline-flex items-center gap-1 whitespace-nowrap')} onClick={() => setGerirPessoas(true)} title="Quem anda de demo (só administrador)">
              <UserCog className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Pessoas da agenda</span>
            </button>
          )}
          <div className="relative min-w-[8rem] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder={modo === 'viaturas' ? 'Versão ou matrícula' : 'Nome'} className="h-8 w-full pl-7 text-base sm:w-48 sm:text-xs" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {(Object.keys(TIPO_RESERVA) as TipoReserva[]).map(t => (
          <span key={t} className="inline-flex items-center gap-1"><span className={cn('h-2.5 w-2.5 rounded-sm', TIPO_RESERVA[t].dot)} />{TIPO_RESERVA[t].label}</span>
        ))}
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-200 dark:bg-amber-500/40" />Fim de semana</span>
        <span className="inline-flex items-center gap-1"><span className="h-3 w-0.5 bg-red-500" />Agora</span>
        <span className="hidden sm:inline">· {HORA_INI}h–{HORA_INI + SLOTS_DIA}h · {pode ? 'clica ou arrasta em slots livres para reservar; clica numa reserva para ver os detalhes' : 'clica numa reserva para ver os detalhes'}</span>
      </div>

      {viaturas === null ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> A carregar…</div>
      ) : linhas.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q ? 'Nada corresponde à pesquisa.' : modo === 'pessoas' ? 'Ainda não há pessoas da agenda: o administrador define-as em "Pessoas da agenda".' : `Sem demos de ${AGENDA_LOCAL} no parque.`}
        </div>
      ) : (
        <div ref={scrollRef} className="overflow-auto rounded-lg border bg-card" style={{ maxHeight: `calc(100dvh - ${isMobile ? 200 : 230}px)`, minHeight: 240 }}>
          <div className="relative" style={{ width: NOME_W + larguraTotal }}>
            {/* Cabeçalho: dias e horas */}
            <div className="sticky top-0 z-20 flex border-b bg-card">
              <div className="sticky left-0 z-30 flex shrink-0 items-end border-r bg-card px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground" style={{ width: NOME_W }}>
                {modo === 'viaturas' ? 'Viatura' : 'Pessoa'}
              </div>
              {dias.map((d, i) => {
                const fds = isFimDeSemana(d);
                const hoje = i === hojeIdx;
                return (
                  <div key={i} className={cn('shrink-0 border-r-2 border-border', fds && 'bg-amber-100 dark:bg-amber-500/20')} style={{ width: diaW }}>
                    <div className={cn('sticky left-0 truncate px-1.5 pt-1 text-[11px] font-bold', fds && 'text-amber-800 dark:text-amber-200', hoje && 'text-primary')}>
                      {DIAS_SEMANA[d.getDay()]} {d.getDate()}/{d.getMonth() + 1}{hoje && ' · hoje'}
                    </div>
                    <div className="flex">
                      {Array.from({ length: SLOTS_DIA }, (_, h) => (
                        <div key={h} className="shrink-0 border-l border-border/60 pb-0.5 pl-0.5 text-[9px] leading-tight text-muted-foreground" style={{ width: vista.slotW }}>
                          {vista.slotW >= 20 || h % 2 === 0 ? HORA_INI + h : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Linhas: uma por viatura */}
            {linhas.map(l => {
              const rs = l.reservas;
              const vermelho = l.estado === 'ocupada' || l.estado === 'sem';
              return (
                <div key={l.key} className="flex border-b last:border-b-0" style={{ height: ROW_H }}>
                  <div className={cn('sticky left-0 z-10 flex shrink-0 flex-col justify-center border-l-[3px] border-r bg-card px-2',
                    l.estado === 'ocupada' ? 'border-l-red-500' : l.estado === 'sem' ? 'border-l-amber-500' : 'border-l-emerald-500')}
                    style={{ width: NOME_W }}
                    title={l.tooltip}>
                    <div className={cn('truncate text-[11px] font-bold tracking-tight', l.mono && 'whitespace-nowrap font-mono')}>{l.titulo}</div>
                    <div className={cn('truncate text-[10px] leading-tight', modo === 'pessoas' && vermelho ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-muted-foreground', modo === 'pessoas' && !vermelho && 'font-mono')}>{l.sub}</div>
                  </div>
                  <div
                    data-linha={l.key}
                    className={cn('relative shrink-0 touch-pan-x touch-pan-y select-none', pode && 'cursor-cell')}
                    style={{ width: larguraTotal, backgroundImage: `repeating-linear-gradient(to right, hsl(var(--border) / 0.6) 0 1px, transparent 1px ${vista.slotW}px)` }}
                    onPointerDown={e => onDown(l.key, e)}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={() => { selRef.current = null; setSelecao(null); }}
                  >
                    {dias.map((d, i) => (
                      <div key={i} className={cn('pointer-events-none absolute inset-y-0 border-r-2 border-border', isFimDeSemana(d) && 'bg-amber-100/60 dark:bg-amber-500/10')}
                        style={{ left: i * diaW, width: diaW }} />
                    ))}
                    {selecao?.linha === l.key && (
                      <div className="pointer-events-none absolute inset-y-1 rounded bg-primary/25 ring-1 ring-primary"
                        style={{ left: xHora(selecao.dia, Math.min(selecao.a, selecao.b)), width: (Math.abs(selecao.b - selecao.a) + 1) * vista.slotW }} />
                    )}
                    {rs.flatMap(r0 => {
                      const r = comAjuste(r0);
                      const aArrastar = ajuste?.id === r.id;
                      const semFim = !r.fim;
                      // Sem fim: até à marcação seguinte ou, sem ela, até ao fim da janela.
                      const segs = segmentos(new Date(r.inicio), new Date(Math.min(fimMs(r), fimJanela.getTime())), dias);
                      return segs.map((s, idx) => {
                        const left = xHora(s.dia, s.de);
                        const width = Math.max(4, (s.ate - s.de) * vista.slotW);
                        const quem = modo === 'pessoas'
                          ? `${matriculaDe(viaturaDe.get(r.chassis), r.chassis)}${r.tipo === 'cliente' && r.cliente_nome ? ` · ${r.cliente_nome}` : ''}`
                          : r.tipo === 'cliente' ? r.cliente_nome ?? '' : r.responsavel_nome;
                        const setaIni = pode && s.primeiro && width >= 24;
                        const setaFim = pode && (s.ultimo || (semFim && idx === segs.length - 1));
                        const texto = aArrastar ? fmtDiaHora(ajuste.t) : `${quem}${semFim && idx === segs.length - 1 ? ' · sem fim' : ''}`;
                        const seta = (lado: Ajuste['lado']) => (
                          <span
                            role="presentation"
                            title={lado === 'ini' ? 'Arrasta para mudar o início' : semFim ? 'Arrasta para marcar o fim' : 'Arrasta para mudar o fim'}
                            className={cn('absolute inset-y-0 z-[2] flex w-3 cursor-ew-resize items-center justify-center bg-black/15 opacity-70 hover:bg-black/30 hover:opacity-100',
                              lado === 'ini' ? 'left-0' : 'right-0')}
                            style={{ touchAction: 'none' }}
                            onPointerDown={e => onAjusteDown(r0, lado, e)}
                            onPointerMove={onAjusteMove}
                            onPointerUp={onAjusteUp}
                            onPointerCancel={onAjusteCancel}
                          >
                            <MoveHorizontal className="h-2.5 w-2.5" />
                          </span>
                        );
                        return (
                          <button
                            key={`${r.id}-${s.dia}`}
                            type="button"
                            className={cn('absolute inset-y-1 z-[1] overflow-hidden truncate text-left text-[10px] font-semibold shadow-sm', TIPO_RESERVA[r.tipo].bar,
                              setaIni ? 'pl-3.5' : 'pl-1', setaFim ? 'pr-3.5' : 'pr-1',
                              s.primeiro ? 'rounded-l' : 'border-l-2 border-dashed border-white/70', s.ultimo ? 'rounded-r' : 'border-r-2 border-dashed border-white/70',
                              aArrastar && 'ring-2 ring-primary ring-offset-1')}
                            style={{ left, width, lineHeight: `${ROW_H - 10}px`,
                              ...(semFim && idx === segs.length - 1 && !s.ultimo ? { maskImage: 'linear-gradient(to right, black calc(100% - 24px), rgba(0,0,0,0.35))' } : {}) }}
                            title={`${fmtDiaHora(new Date(r.inicio))} → ${fmtFim(r)} · ${matriculaDe(viaturaDe.get(r.chassis), r.chassis)} · ${r.responsavel_nome}${r.cliente_nome ? ` · ${r.cliente_nome}` : ''}`}
                            onPointerDown={e => e.stopPropagation()}
                            onClick={() => { if (!semCliqueRef.current) setDetalhe(r0); }}
                          >
                            {setaIni && seta('ini')}
                            {width >= 28 || aArrastar ? texto : ''}
                            {setaFim && seta('fim')}
                          </button>
                        );
                      });
                    })}
                    {xAgora !== null && <div className="pointer-events-none absolute inset-y-0 z-[2] w-0.5 bg-red-500" style={{ left: xAgora }} />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detalhes de uma reserva */}
      <Dialog open={!!detalhe} onOpenChange={o => { if (!o) setDetalhe(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {detalhe && (() => {
            const v = viaturaDe.get(detalhe.chassis);
            const de = new Date(detalhe.inicio);
            const fimEf = fimMs(detalhe);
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
                  <dd className="font-semibold">
                    {detalhe.fim
                      ? new Date(detalhe.fim).toLocaleString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : <>Sem data de fim{Number.isFinite(fimEf) && <span className="block text-xs font-normal text-muted-foreground">Até à marcação seguinte: {fmtDiaHora(new Date(fimEf))}</span>}</>}
                  </dd>
                  <dt className="text-muted-foreground">Duração</dt>
                  <dd>{Number.isFinite(fimEf) ? duracao(de, new Date(fimEf)) : `em aberto (${duracao(de, new Date(Math.max(now.getTime(), de.getTime())))} até agora)`}</dd>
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
                {pode && fimMs(detalhe) > now.getTime() && (
                  <div className="flex flex-wrap gap-2 rounded-lg border bg-muted/40 p-2">
                    <button type="button" className={btnPrimary} onClick={() => abrirTroca(detalhe)}>
                      <ArrowRightLeft className="h-3.5 w-3.5" /> Passar a colega
                    </button>
                    {ativaEm(detalhe, now) && (
                      <button type="button" className={btnSecondary} onClick={() => void devolver(detalhe)}>
                        <CornerDownLeft className="h-3.5 w-3.5" /> Devolver agora
                      </button>
                    )}
                  </div>
                )}
                {pode && (
                  <DialogFooter className="gap-2 sm:gap-2">
                    <button type="button" className={cn(btnSecondary, 'text-destructive')} onClick={() => apagar(detalhe)}><Trash2 className="h-3.5 w-3.5" /> Apagar</button>
                    <button type="button" className={btnSecondary} onClick={() => editar(detalhe)}><Pencil className="h-3.5 w-3.5" /> Editar</button>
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
                <DialogDescription>A viatura fica ocupada entre o início e o fim. Sem data de fim, fica ocupada até à marcação seguinte.</DialogDescription>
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
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="ag-fim" className="text-xs">Fim</Label>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
                        <input type="checkbox" className="rounded border-border" checked={form.semFim}
                          onChange={e => setForm({ ...form, semFim: e.target.checked })} />
                        Sem data de fim
                      </label>
                    </div>
                    <Input id="ag-fim" type="datetime-local" step={900} value={form.semFim ? '' : form.fim} disabled={form.semFim} className="text-base sm:text-sm"
                      placeholder="Sem data de fim"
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
      {/* Marcações no mesmo período: corrigir ou aceitar o período que sobra */}
      <Dialog open={!!conflito} onOpenChange={o => { if (!o && !aGravar) setConflito(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {conflito && (() => {
            const { input, analise } = conflito;
            const v = viaturaDe.get(input.chassis);
            const pedido = `${fmtDiaHora(new Date(input.inicio))} → ${input.fim ? fmtDiaHora(new Date(input.fim)) : 'sem data de fim'}`;
            const quem = (r: Reserva) => `${r.responsavel_nome}${r.tipo === 'cliente' && r.cliente_nome ? ` (cliente ${r.cliente_nome})` : ''}`;
            const sug = analise.sugestao;
            const bloqueado = analise.bloqueios.length > 0;
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    {bloqueado ? 'Já existe uma marcação neste período' : 'Atenção a outra marcação'}
                  </DialogTitle>
                  <DialogDescription>
                    {matriculaDe(v, input.chassis)} · pedido: <b>{pedido}</b>
                  </DialogDescription>
                </DialogHeader>
                <ul className="space-y-1.5 text-sm">
                  {analise.bloqueios.map(r => (
                    <li key={r.id} className="rounded-md border border-red-200 bg-red-50 px-2 py-1.5 dark:border-red-500/40 dark:bg-red-500/10">
                      <b>{quem(r)}</b> tem a viatura de {fmtDiaHora(new Date(r.inicio))} a {fmtFim(r)}.
                    </li>
                  ))}
                  {analise.cortadas.map(r => (
                    <li key={r.id} className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 dark:border-amber-500/40 dark:bg-amber-500/10">
                      <b>{quem(r)}</b> tem a viatura desde {fmtDiaHora(new Date(r.inicio))} sem data de fim. Com esta marcação, tem de a devolver até <b>{fmtDiaHora(new Date(input.inicio))}</b>.
                    </li>
                  ))}
                  {analise.limite && (
                    <li className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 dark:border-amber-500/40 dark:bg-amber-500/10">
                      Sem data de fim, a viatura fica disponível só até <b>{fmtDiaHora(new Date(analise.limite.inicio))}</b>, quando começa a marcação de <b>{quem(analise.limite)}</b>.
                    </li>
                  )}
                </ul>
                {bloqueado && (
                  <p className="text-sm">
                    {sug
                      ? <>Período livre: <b>{fmtDiaHora(sug.inicio)} → {sug.fim ? fmtDiaHora(sug.fim) : sug.limite ? `sem fim (até ${fmtDiaHora(new Date(sug.limite.inicio))})` : 'sem data de fim'}</b>. Corrige a marcação ou aceita este período.</>
                      : 'Não há período livre a partir do início pedido. Corrige a marcação.'}
                  </p>
                )}
                <DialogFooter className="gap-2 sm:gap-2">
                  <button type="button" className={btnSecondary} disabled={aGravar} onClick={corrigirConflito}>
                    <Pencil className="h-3.5 w-3.5" /> Corrigir
                  </button>
                  {(!bloqueado || sug) && (
                    <button type="button" className={btnPrimary} disabled={aGravar} onClick={() => void aceitarConflito()}>
                      {aGravar ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {bloqueado ? 'Aceitar período livre' : 'Aceitar e gravar'}
                    </button>
                  )}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {isAdmin && (
        <GestaoPessoas aberto={gerirPessoas} lista={lista}
          onFechar={() => setGerirPessoas(false)}
          onMudou={() => carregarPessoasAgenda().then(setLista).catch(() => undefined)} />
      )}

      {/* Passar a viatura a um colega */}
      <Dialog open={!!troca} onOpenChange={o => { if (!o && !aGravar) setTroca(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {troca && (() => {
            const r = troca.reserva;
            const v = viaturaDe.get(r.chassis);
            return (
              <>
                <DialogHeader>
                  <DialogTitle>Passar {matriculaDe(v, r.chassis)}</DialogTitle>
                  <DialogDescription>
                    A reserva de <b>{r.responsavel_nome}</b> termina no momento da troca e a viatura fica com o colega {r.fim ? `até ${fmtDiaHora(new Date(r.fim))}` : 'sem data de fim'}.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="ag-para" className="text-xs">Para</Label>
                    <select id="ag-para" className="h-10 w-full rounded-md border border-input bg-background px-2 text-base sm:h-9 sm:text-sm"
                      value={troca.para} onChange={e => setTroca({ ...troca, para: e.target.value })}>
                      <option value="">Escolhe…</option>
                      {opcoesTroca.map(p => (
                        <option key={respKey(p)} value={respKey(p)}>{p.nome}{semCarroKeys.has(chavePessoa(p)) ? ' · sem carro' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ag-momento" className="text-xs">Quando</Label>
                    <Input id="ag-momento" type="datetime-local" step={900} value={troca.momento} className="text-base sm:text-sm"
                      onChange={e => setTroca({ ...troca, momento: e.target.value })} />
                  </div>
                </div>
                <DialogFooter className="gap-2 sm:gap-2">
                  <button type="button" className={btnSecondary} disabled={aGravar} onClick={() => setTroca(null)}>Cancelar</button>
                  <button type="button" className={btnPrimary} disabled={aGravar || !troca.para} onClick={() => void confirmarTroca()}>
                    {aGravar ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="h-3.5 w-3.5" />} Passar
                  </button>
                </DialogFooter>
              </>
            );
          })()}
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

/* ── Painel de agora: viaturas livres e colegas sem carro ─────────────────────
 * O que se procura quando há uma troca: que carro está livre (e até quando) e quem
 * ficou sem carro (e desde quando). Clicar começa uma reserva já preenchida.
 * ──────────────────────────────────────────────────────────────────────────── */

const fmtQuando = (d: Date, now: Date) => {
  const dias = Math.round((inicioDoDia(d).getTime() - inicioDoDia(now).getTime()) / 86_400_000);
  if (dias === 0) return `hoje ${fmtHora(d)}`;
  if (dias === 1) return `amanhã ${fmtHora(d)}`;
  if (dias === -1) return `ontem ${fmtHora(d)}`;
  return `${DIAS_SEMANA[d.getDay()].toLowerCase()} ${d.getDate()}/${d.getMonth() + 1}`;
};

function PainelAgora({ recolhido, estado, pode, viaturaDe, now, semLista, isAdmin, onGerir, onViatura, onPessoa, onReserva }: {
  recolhido: boolean; // no telemóvel abre só com os totais
  estado: ReturnType<typeof estadoParque>;
  pode: boolean;
  viaturaDe: Map<string, ViaturaAgenda>;
  now: Date;
  semLista: boolean;
  isAdmin: boolean;
  onGerir: () => void;
  onViatura: (chassis: string) => void;
  onPessoa: (p: Responsavel) => void;
  onReserva: (r: Reserva) => void;
}) {
  const [aberto, setAberto] = useState(!recolhido);
  const total = estado.livres.length + estado.ocupadas.length;
  const cartao = 'flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[11px] leading-tight transition-colors';
  return (
    <div className="rounded-lg border bg-card">
      <button type="button" onClick={() => setAberto(a => !a)}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-left text-xs">
        <span className="font-bold uppercase tracking-wider text-muted-foreground">Agora · {fmtHora(now)}</span>
        <span className="inline-flex items-center gap-1"><Car className="h-3.5 w-3.5 text-emerald-600" /><b>{estado.livres.length}</b> de {total} livres</span>
        <span className="inline-flex items-center gap-1"><UserX className="h-3.5 w-3.5 text-amber-600" /><b>{estado.semCarro.length}</b> sem carro</span>
        <span className="ml-auto text-[10px] text-muted-foreground">{aberto ? 'esconder' : 'mostrar'}</span>
      </button>
      {aberto && (
        <div className="grid gap-3 border-t p-3 md:grid-cols-2">
          <section className="min-w-0 space-y-1.5">
            <h2 className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Viaturas livres</h2>
            {estado.livres.length === 0 ? <p className="text-[11px] text-muted-foreground">Todas as demos estão ocupadas.</p> : (
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                {estado.livres.map(({ viatura: v, ate }) => (
                  <button key={v.chassis} type="button" disabled={!pode} onClick={() => onViatura(v.chassis)}
                    title={pode ? 'Reservar esta viatura' : undefined}
                    className={cn(cartao, 'border-emerald-300 bg-emerald-50 enabled:hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-500/10 dark:enabled:hover:bg-emerald-500/20')}>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    <span className="min-w-0">
                      <span className="block whitespace-nowrap font-mono font-bold">{v.matricula ? formatMatricula(v.matricula) : '—'}</span>
                      <span className="block max-w-[9rem] truncate text-[10px] text-muted-foreground">
                        {versaoViatura(v)} · {ate ? `até ${fmtQuando(ate, now)}` : 'livre'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
          <section className="min-w-0 space-y-1.5">
            <h2 className="text-[11px] font-bold text-amber-700 dark:text-amber-400">Sem carro</h2>
            {semLista ? (
              <p className="text-[11px] text-muted-foreground">
                Ainda não está definido quem anda de demo.{' '}
                {isAdmin ? <button type="button" className="font-semibold text-primary underline" onClick={onGerir}>Definir pessoas da agenda</button> : 'Pede ao administrador.'}
              </p>
            ) : estado.semCarro.length === 0 ? <p className="text-[11px] text-muted-foreground">Toda a gente tem carro.</p> : (
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                {estado.semCarro.map(({ pessoa: p, desde, proxima }) => (
                  <button key={chavePessoa(p)} type="button" disabled={!pode} onClick={() => onPessoa(p)}
                    title={pode ? `Dar uma viatura a ${p.nome}` : undefined}
                    className={cn(cartao, 'border-amber-300 bg-amber-50 enabled:hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-500/10 dark:enabled:hover:bg-amber-500/20')}>
                    <UserX className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{p.nome}</span>
                      <span className="block max-w-[10rem] truncate text-[10px] text-muted-foreground">
                        {proxima
                          ? `recebe ${matriculaDe(viaturaDe.get(proxima.chassis), proxima.chassis)} ${fmtQuando(new Date(proxima.inicio), now)}`
                          : desde ? `desde ${fmtQuando(desde, now)}` : 'sem reservas recentes'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
          {estado.porViatura.length > 0 && (
            <section className="min-w-0 space-y-1.5 md:col-span-2" aria-label="Quem tem cada viatura">
              <h2 className="text-[11px] font-bold text-muted-foreground">Quem tem cada viatura</h2>
              <div className="max-h-72 overflow-auto rounded-md border">
                <table className="w-full min-w-[560px] text-[11px]">
                  <thead className="sticky top-0 bg-card shadow-[0_1px_0_0_hsl(var(--border))]">
                    <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-2 py-1.5">Viatura</th><th className="px-2 py-1.5">Com quem</th>
                      <th className="px-2 py-1.5">Até</th><th className="px-2 py-1.5">A seguir</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estado.porViatura.map(({ viatura: v, atual, proxima }) => {
                      const clicavel = !!atual || pode;
                      const abrir = () => (atual ? onReserva(atual) : pode && onViatura(v.chassis));
                      return (
                        <tr key={v.chassis} onClick={clicavel ? abrir : undefined}
                          onKeyDown={clicavel ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } } : undefined}
                          tabIndex={clicavel ? 0 : undefined}
                          title={atual ? 'Clica para passar ou devolver' : pode ? 'Clica para reservar' : undefined}
                          className={cn('border-b last:border-0', clicavel && 'cursor-pointer hover:bg-muted focus-visible:bg-muted focus-visible:outline-none')}>
                          <td className="px-2 py-1.5">
                            <span className="font-mono font-bold">{v.matricula ? formatMatricula(v.matricula) : '—'}</span>
                            <span className="ml-1.5 text-muted-foreground">{versaoViatura(v)}</span>
                          </td>
                          <td className="px-2 py-1.5">
                            {atual ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className={cn('h-2 w-2 shrink-0 rounded-full', TIPO_RESERVA[atual.tipo].dot)} />
                                <span className="font-semibold">{atual.responsavel_nome}</span>
                                {atual.tipo === 'cliente' && (
                                  <span className="text-muted-foreground">· cliente{atual.cliente_nome ? ` ${atual.cliente_nome}` : ''}</span>
                                )}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />Livre
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground">
                            {atual ? (Number.isFinite(fimMs(atual)) ? fmtQuando(new Date(fimMs(atual)), now) : 'sem fim') : '—'}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {proxima ? `${proxima.responsavel_nome}${proxima.tipo === 'cliente' ? ' (cliente)' : ''} · ${fmtQuando(new Date(proxima.inicio), now)}` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Pessoas da agenda (só administrador) ─────────────────────────────────────
 * Quem anda de demo: conta para "sem carro", tem linha na vista por pessoa e pode
 * ser responsável de uma reserva. Escolhe-se dos utilizadores da plataforma; os do
 * local da agenda aparecem primeiro. A base de dados só deixa o administrador gravar.
 * ──────────────────────────────────────────────────────────────────────────── */

function GestaoPessoas({ aberto, lista, onFechar, onMudou }: {
  aberto: boolean;
  lista: Responsavel[];
  onFechar: () => void;
  onMudou: () => void;
}) {
  const [utilizadores, setUtilizadores] = useState<Awaited<ReturnType<typeof carregarUtilizadores>> | null>(null);
  const [q, setQ] = useState('');
  const [aMudar, setAMudar] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto || utilizadores) return;
    carregarUtilizadores().then(setUtilizadores).catch(e => { toast.error((e as Error).message); setUtilizadores([]); });
  }, [aberto, utilizadores]);

  const naLista = useMemo(() => new Set(lista.map(p => p.email ?? '')), [lista]);
  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = (utilizadores ?? []).filter(u => !t || `${u.nome} ${u.email}`.toLowerCase().includes(t));
    const doLocal = (u: { locais: string[] }) => (u.locais.includes(AGENDA_LOCAL) ? 0 : 1);
    return [...l].sort((a, b) => Number(!naLista.has(a.email)) - Number(!naLista.has(b.email)) || doLocal(a) - doLocal(b) || a.nome.localeCompare(b.nome, 'pt'));
  }, [utilizadores, q, naLista]);

  async function alternar(u: { nome: string; email: string }) {
    setAMudar(u.email);
    try {
      if (naLista.has(u.email)) await removerPessoaAgenda(u.email);
      else await adicionarPessoaAgenda(u);
      onMudou();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAMudar(null);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) onFechar(); }}>
      <DialogContent className="flex max-h-[90dvh] max-w-md flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><UserCog className="h-4 w-4" /> Pessoas da agenda</DialogTitle>
          <DialogDescription>
            Quem anda de demo. Só estas pessoas contam para "sem carro", têm linha na vista por pessoa e podem ser responsáveis de uma reserva.
            {' '}<b>{lista.length}</b> na lista.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Nome ou email" className="h-9 pl-7 text-base sm:text-sm" />
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {utilizadores === null ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> A carregar…</div>
          ) : visiveis.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Ninguém corresponde à pesquisa.</p>
          ) : (
            <ul className="divide-y">
              {visiveis.map(u => {
                const dentro = naLista.has(u.email);
                return (
                  <li key={u.email} className="flex items-center gap-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{u.nome}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{u.email}{u.locais.length ? ` · ${u.locais.join(', ')}` : ''}</div>
                    </div>
                    <button type="button" disabled={aMudar === u.email} onClick={() => void alternar(u)}
                      className={cn('inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold',
                        dentro ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-red-50 hover:text-red-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'hover:bg-muted')}
                      title={dentro ? 'Tirar da agenda' : 'Pôr na agenda'}>
                      {aMudar === u.email ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : dentro ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      {dentro ? 'Na agenda' : 'Adicionar'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <DialogFooter>
          <button type="button" className={btnSecondary} onClick={onFechar}>Fechar</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
