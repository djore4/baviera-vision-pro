import type { AlertaGrupo, AlertaItem, ResumoDia, Severidade } from '@/lib/painel';
import type { Notification } from '@/lib/notifications';

/* ── Widget do Diário (ecrã inicial do smartphone) ───────────────────────────
 * A app Android "Caetano M Pro" mostra um widget nativo no ambiente de trabalho.
 * Os números não são recalculados no telemóvel: a app abre, em segundo plano, a
 * rota /widget/dados com a sessão do próprio utilizador, que corre o mesmo
 * useDiario do tab e entrega este resumo à app pela ponte `window.CaetanoWidget`.
 * Assim o widget mostra exatamente o que o Diário mostraria a essa pessoa.
 * ──────────────────────────────────────────────────────────────────────────── */

export const WIDGET_VERSAO = 1;
/** Quantas pendências o widget lista (por ordem de urgência). */
export const WIDGET_MAX_ITENS = 3;

export interface WidgetItem {
  titulo: string;
  detalhe: string;
  resp: string | null;
  /** "3 d", "faltam 2 d"… */
  chip: string | null;
  severidade: Severidade;
}

export interface WidgetDiario {
  v: number;
  estado: 'ok' | 'sem-acesso';
  saudacao: string;
  nome: string | null;
  /** "Os meus", "Toda a equipa"… */
  vista: string;
  urgentes: number;
  pendentes: number;
  mensagens: number;
  entregasHoje: number;
  itens: WidgetItem[];
  atualizadoEm: string;
}

const PESO: Record<Severidade, number> = { alta: 0, media: 1, info: 2 };

const chipDe = (i: AlertaItem): string | null =>
  i.chip ?? (i.dias != null ? `${i.dias} d` : null);

/** As pendências mais urgentes: alta → média, e dentro de cada uma a que dura há mais tempo. Avisos (info) ficam de fora. */
export function itensParaWidget(grupos: AlertaGrupo[], max = WIDGET_MAX_ITENS): WidgetItem[] {
  return grupos
    .flatMap(g => g.itens.filter(i => i.severidade !== 'info').map(i => ({ i, regra: g.regra.titulo })))
    .sort((a, b) => PESO[a.i.severidade] - PESO[b.i.severidade] || (b.i.dias ?? -1) - (a.i.dias ?? -1))
    .slice(0, max)
    .map(({ i, regra }) => ({
      titulo: i.titulo, detalhe: regra, resp: i.resp, chip: chipDe(i), severidade: i.severidade,
    }));
}

export function resumoParaWidget(p: {
  saudacao: string;
  nome: string | null;
  vista: string;
  grupos: AlertaGrupo[];
  mensagens: Notification[];
  resumo: ResumoDia;
  agora?: Date;
}): WidgetDiario {
  return {
    v: WIDGET_VERSAO,
    estado: 'ok',
    saudacao: p.saudacao,
    nome: p.nome,
    vista: p.vista,
    urgentes: p.grupos.reduce((s, g) => s + g.urgentes, 0),
    pendentes: p.grupos.reduce((s, g) => s + g.itens.filter(i => i.severidade !== 'info').length, 0),
    mensagens: p.mensagens.length,
    entregasHoje: p.resumo.entregasHoje,
    itens: itensParaWidget(p.grupos),
    atualizadoEm: (p.agora ?? new Date()).toISOString(),
  };
}

interface PonteWidget { publicar: (json: string) => void }
declare global { interface Window { CaetanoWidget?: PonteWidget } }

/** Só existe dentro da app Android. */
export const temPonteWidget = () => typeof window !== 'undefined' && !!window.CaetanoWidget;

export function publicarNoWidget(dados: WidgetDiario | { v: number; estado: 'sem-acesso' }): boolean {
  if (!temPonteWidget()) return false;
  try { window.CaetanoWidget!.publicar(JSON.stringify(dados)); return true; } catch { return false; }
}
