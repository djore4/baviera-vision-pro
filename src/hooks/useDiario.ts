import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/App';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { carregarEntradasParque, type EntradasParque } from '@/lib/lead-time-entrega';
import { apagarParaMim, listNotifications, type Notification } from '@/lib/notifications';
import { isRetailType } from '@/lib/viaturas';
import { isRetiredMember } from '@/lib/team';
import { carregarLeadsCme, type LeadsPorEnc } from '@/lib/leads-cme';
import { alertasSeguros } from '@/lib/painel-seguros';
import { listParque, listSeguros, listVendidas, type Seguro, type ViaturaParque, type ViaturaVendida } from '@/lib/seguros';
import {
  calcAlertas, calcDetalheDia, calcResumoDia, carregarBaixas, carregarEventosPainel, carregarPedidos, carregarPremiosDemo, chaveBaixa, mensagensDoPainel, meuResp, nomeCurto,
  type Baixa, type EventoPainel, type PedidoPainel, type PremioDemo, type RegraId, type RespFiltro,
} from '@/lib/painel';

/* ── Dados do Diário ─────────────────────────────────────────────────────────
 * Tudo o que o tab Diário (PainelPage) e o widget de smartphone (DiarioWidgetPage)
 * mostram: carregamentos, escopo (equipa / os meus / um comercial), alertas por
 * regra, resumo do dia e mensagens. Um só sítio, para as duas vistas nunca
 * divergirem nos números.
 * ──────────────────────────────────────────────────────────────────────────── */

const REFRESH_MS = 2 * 60 * 1000;

export type Escopo = 'equipa' | 'meus' | string;

/** Perfis que acompanham a equipa toda (p. ex. o Genius, responsável pelas Leads CME de todos):
 *  o Diário abre em "Toda a equipa" mesmo quando as iniciais coincidem com um comercial. */
export const PERFIS_EQUIPA = new Set(['Genius']);
/** Os seguros pendentes são geridos pelos chefes de vendas e pelos Genius (e pela administração), não pelos vendedores. */
export const PERFIS_SEGUROS = new Set(['Chefe de Vendas', 'Genius']);

/** Regras que não são do Genius (tarefas do vendedor/financeiro, negócios quentes e comissões/animações):
 *  um Genius nunca as vê, qualquer que seja a vista; o admin também não, quando escolhe um Genius. */
export const REGRAS_FORA_GENIUS = new Set<RegraId>(['sem-bizagi', 'financiamento-bmw', 'negocio-quente', 'premio-venda']);

/** Quem reporta a quem (iniciais): a vista de um chefe inclui os pendentes de quem lhe reporta.
 *  O Chefe de Vendas VU (TS) reporta ao JD. */
export const REPORTA_A: Record<string, string[]> = { JD: ['TS'] };

/** Estados com a viatura ainda por entregar: quem os tem aparece no seletor, mesmo fora da equipa VN. */
const EM_ABERTO = new Set(['Carteira', 'Matricula']);

export const saudacao = (h: number) => (h < 12 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite');

export function useDiario() {
  const { session } = useAuth();
  const { data, refresh } = useData();
  const { isAdmin, canView, canEdit, me, effectiveEmail, roleName, allUsers = [] } = usePermissions();
  const veSeguros = canView('seguros') && (isAdmin || (!!roleName && PERFIS_SEGUROS.has(roleName)));
  const email = effectiveEmail ?? session?.user.email ?? null;
  // Quem está de facto autenticado (no "Ver como" o email acima é o do outro): é quem apaga as suas notificações.
  const emailSessao = session?.user.email ?? null;
  const nome = nomeCurto(me?.nome, email) || email;
  const nomeSaudacao = nomeCurto(me?.nome, email);
  const podeAbrirRegistos = canEdit('dados') || canEdit('database');

  const [entradas, setEntradas] = useState<EntradasParque | null>(null);
  const [eventos, setEventos] = useState<EventoPainel[]>([]);
  const [baixas, setBaixas] = useState<Baixa[]>([]);
  const [leadsCme, setLeadsCme] = useState<LeadsPorEnc | null>(null);
  const [notificacoes, setNotificacoes] = useState<Notification[]>([]);
  const [premios, setPremios] = useState<PremioDemo[]>([]);
  const veDemos = canView('demos');
  const [seguros, setSeguros] = useState<{ lista: Seguro[]; vendidas: ViaturaVendida[]; parque: ViaturaParque[] } | null>(null);
  const [pedidos, setPedidos] = useState<PedidoPainel[]>([]);
  // "Hoje" refresca com os dados (a página pode ficar aberta de um dia para o outro).
  const [hoje, setHoje] = useState(() => new Date());
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

  // Os carregamentos são assíncronos: ao sair da página (ou no fim de um teste) já não se escreve no estado.
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const carregar = useCallback(async () => {
    const [ent, ev, notif, bx, lc, seg, pr, pd] = await Promise.all([
      carregarEntradasParque().catch(() => null),
      carregarEventosPainel().catch(() => [] as EventoPainel[]),
      listNotifications(emailSessao).catch(() => [] as Notification[]),
      carregarBaixas().catch(() => [] as Baixa[]),
      carregarLeadsCme().catch(() => null),
      // Seguros: só para quem tem acesso ao tab (os pendentes aparecem no Diário).
      veSeguros
        ? Promise.all([listSeguros(), listVendidas(), listParque()])
            .then(([lista, vendidas, parque]) => ({ lista, vendidas, parque })).catch(() => null)
        : Promise.resolve(null),
      veDemos ? carregarPremiosDemo().catch(() => [] as PremioDemo[]) : Promise.resolve([] as PremioDemo[]),
      carregarPedidos().catch(() => [] as PedidoPainel[]),
    ]);
    if (!vivo.current) return;
    setEntradas(ent); setEventos(ev); setNotificacoes(notif); setBaixas(bx); setLeadsCme(lc); setSeguros(seg); setPremios(pr); setPedidos(pd);
    const agora = new Date();
    setHoje(agora); setAtualizadoEm(agora);
  }, [veSeguros, veDemos, emailSessao]);

  useEffect(() => {
    carregar();
    const id = window.setInterval(carregar, REFRESH_MS);
    const onFocus = () => carregar();
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(id); window.removeEventListener('focus', onFocus); };
  }, [carregar]);

  const control = useMemo(() => data?.control ?? [], [data]);
  // Comerciais do seletor: os da equipa VN e quem ainda tem viaturas por entregar em seu nome
  // (p. ex. o Chefe de Vendas VU, que já não está na escala VN, ou o próprio chefe).
  const resps = useMemo(() => {
    const comAbertos = new Set(control.filter(r => EM_ABERTO.has(r.status) && r.resp.trim()).map(r => r.resp.trim()));
    const todos = new Set(control.filter(r => r.resp.trim() && (isRetailType(r.type) || comAbertos.has(r.resp.trim()))).map(r => r.resp.trim()));
    return [...todos].filter(r => !isRetiredMember(r) || comAbertos.has(r)).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [control]);
  const eu = useMemo(() => meuResp(nome, resps), [nome, resps]);

  // Por omissão, quem é comercial vê "Os meus"; os restantes (chefia, financeiro, Genius) veem a equipa.
  const [escopo, setEscopo] = useState<Escopo | null>(null);
  const acompanhaEquipa = !!roleName && PERFIS_EQUIPA.has(roleName);
  const escopoAtual: Escopo = escopo ?? (eu && !acompanhaEquipa ? 'meus' : 'equipa');
  // Os Genius da plataforma (o administrador escolhe-os no seletor para ver o Diário deles).
  const genius = useMemo(
    () => (isAdmin ? allUsers.filter(u => u.perfil && PERFIS_EQUIPA.has(u.perfil) && u.email) : [])
      .map(u => ({ valor: `genius:${(u.email ?? '').toLowerCase()}`, nome: (u.nome ?? '').trim() || u.email || '' }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt')),
    [isAdmin, allUsers]);
  const vistaGenius = escopoAtual.startsWith('genius:') || acompanhaEquipa;
  const comSubordinados = (r: string | null): RespFiltro => (r ? [r, ...(REPORTA_A[r.toUpperCase()] ?? [])] : null);
  const respFiltro: string[] | null = escopoAtual === 'equipa' || escopoAtual.startsWith('genius:') ? null
    : (comSubordinados(escopoAtual === 'meus' ? eu : escopoAtual) as string[] | null);
  const mostrarResp = !respFiltro || respFiltro.length > 1;

  // Avisos com um pedido à espera do administrador (`${regra}:${chave}`).
  const pendentesAprovacao = useMemo(() => new Set(pedidos.map(p => chaveBaixa(p.regra, p.chave))), [pedidos]);
  const chavesBaixa = useMemo(() => new Set(baixas.map(b => chaveBaixa(b.regra, b.chave))), [baixas]);
  const pendentesSeguros = useMemo(
    // Os seguros não têm dono: aparecem na vista da equipa, de um Genius ou do próprio (chefe/Genius/admin),
    // mas não quando se escolhe um comercial no seletor (os vendedores não tratam seguros).
    () => (veSeguros && seguros && (escopoAtual === 'equipa' || escopoAtual === 'meus' || escopoAtual.startsWith('genius:'))
      ? alertasSeguros(seguros.lista, seguros.vendidas, seguros.parque, hoje) : []),
    [veSeguros, seguros, hoje, escopoAtual]);
  const grupos = useMemo(
    () => calcAlertas(control, { hoje, entradas, eventos, leadsCme, baixas: chavesBaixa, resp: respFiltro, seguros: pendentesSeguros, premios })
      .filter(g => !(vistaGenius && REGRAS_FORA_GENIUS.has(g.regra.id))),
    [control, hoje, entradas, eventos, leadsCme, chavesBaixa, respFiltro, pendentesSeguros, premios, vistaGenius]);
  const resumo = useMemo(() => calcResumoDia(control, hoje, respFiltro), [control, hoje, respFiltro]);
  const detalheDia = useMemo(() => calcDetalheDia(control, hoje, respFiltro), [control, hoje, respFiltro]);
  const mensagens = useMemo(() => mensagensDoPainel(notificacoes, email, canView), [notificacoes, email, canView]);

  const contagens = useMemo(() => ({
    urgentes: grupos.reduce((s, g) => s + g.urgentes, 0),
    acionaveis: grupos.reduce((s, g) => s + g.itens.filter(i => i.severidade !== 'info').length, 0),
    avisos: grupos.reduce((s, g) => s + g.itens.filter(i => i.severidade === 'info').length, 0),
    temPendencias: grupos.some(g => g.itens.length > 0),
  }), [grupos]);

  /** Apaga a mensagem só para quem está autenticado (sai do Diário e do sino). */
  const apagarMensagem = useCallback(async (id: string) => {
    if (!emailSessao) return;
    await apagarParaMim(id, emailSessao);
    setNotificacoes(prev => prev.filter(n => n.id !== id));
  }, [emailSessao]);
  const removerNotificacao = useCallback((id: string) => setNotificacoes(prev => prev.filter(n => n.id !== id)), []);
  const recarregarTudo = useCallback(async () => { await Promise.all([refresh(), carregar()]); }, [refresh, carregar]);

  return {
    pronto: !!data,
    email, nome, nomeSaudacao, isAdmin, canView, podeAbrirRegistos,
    hoje, atualizadoEm, carregar, recarregarTudo,
    resps, eu, escopoAtual, setEscopo, respFiltro, mostrarResp, genius, reportaA: eu ? REPORTA_A[eu.toUpperCase()] ?? [] : [],
    grupos, resumo, detalheDia, mensagens, baixas, contagens,
    apagarMensagem, removerNotificacao, pedidos, pendentesAprovacao,
  };
}

export type DiarioEstado = ReturnType<typeof useDiario>;
export type { RegraId };
