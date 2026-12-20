import { supabase as typedClient } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';

/* ── Qualidade (Transversal) — ações de qualidade/melhoria contínua e auditorias ──
 * Cada ação tem dono (responsável), quem a acompanha (gestora), prazo e estado. O histórico
 * guarda os pontos de situação e as mudanças de estado, responsável e prazo (estas pelo
 * trigger). Uma ação pode sair de uma auditoria e pode ligar-se a uma ocorrência do tab
 * Instalações: quando a ocorrência fica resolvida, a base de dados fecha a ação.
 * "Parada" = ativa e sem ponto de situação (nem mudança de estado) há mais de DIAS_PARADA.
 *
 * As tabelas não constam dos tipos gerados: cliente sem tipos, como em instalacoes.ts.
 * ──────────────────────────────────────────────────────────────────────────── */

const supabase = typedClient as unknown as SupabaseClient;

const T_ACOES = 'qualidade_acoes';
const T_HIST = 'qualidade_historico';
const T_AUD = 'qualidade_auditorias';

export const DIAS_PARADA = 7;

/* ── Enumerações ─────────────────────────────────────────────────────────────── */

export type Estado = 'aberta' | 'em_curso' | 'aguarda_terceiros' | 'fechada' | 'cancelada';
export const ESTADOS: { value: Estado; label: string; cls: string }[] = [
  { value: 'aberta', label: 'Aberta', cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  { value: 'em_curso', label: 'Em curso', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  { value: 'aguarda_terceiros', label: 'Aguarda terceiros', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' },
  { value: 'fechada', label: 'Fechada', cls: 'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300' },
  { value: 'cancelada', label: 'Cancelada', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300' },
];
export const ESTADOS_ATIVOS: Estado[] = ['aberta', 'em_curso', 'aguarda_terceiros'];
export const estadoDef = (e: Estado) => ESTADOS.find(x => x.value === e) ?? ESTADOS[0];
export const isAtiva = (a: Pick<Acao, 'estado'>) => ESTADOS_ATIVOS.includes(a.estado);

export type Prioridade = 'baixa' | 'normal' | 'alta' | 'urgente';
export const PRIORIDADES: { value: Prioridade; label: string; rank: number; cls: string }[] = [
  { value: 'baixa', label: 'Baixa', rank: 0, cls: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300' },
  { value: 'normal', label: 'Normal', rank: 1, cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' },
  { value: 'alta', label: 'Alta', rank: 2, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  { value: 'urgente', label: 'Urgente', rank: 3, cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
];
export const prioridadeDef = (p: Prioridade) => PRIORIDADES.find(x => x.value === p) ?? PRIORIDADES[1];

export type Tema = 'retail_standard' | 'kaizen' | 'sst' | 'ambiente' | 'imagem' | 'instalacoes' | 'compras' | 'formacao' | 'indicadores' | 'satisfacao' | 'outro';
export const TEMAS: { value: Tema; label: string }[] = [
  { value: 'retail_standard', label: 'Retail Standard' },
  { value: 'kaizen', label: 'Kaizen' },
  { value: 'sst', label: 'Segurança e Saúde no Trabalho' },
  { value: 'ambiente', label: 'Ambiente e resíduos' },
  { value: 'imagem', label: 'Imagem e sinalética' },
  { value: 'instalacoes', label: 'Instalações' },
  { value: 'compras', label: 'Compras e pedidos' },
  { value: 'formacao', label: 'Formação' },
  { value: 'indicadores', label: 'Indicadores e reporting' },
  { value: 'satisfacao', label: 'Satisfação de clientes' },
  { value: 'outro', label: 'Outro' },
];
export const temaLabel = (t: Tema) => TEMAS.find(x => x.value === t)?.label ?? t;

export type Origem = 'auditoria_marca' | 'auditoria_kaizen' | 'pgo' | 'pedido_interno' | 'pedido_marca' | 'outra';
export const ORIGENS: { value: Origem; label: string }[] = [
  { value: 'auditoria_marca', label: 'Auditoria da marca' },
  { value: 'auditoria_kaizen', label: 'Auditoria Kaizen' },
  { value: 'pgo', label: 'PGO+' },
  { value: 'pedido_marca', label: 'Pedido da marca' },
  { value: 'pedido_interno', label: 'Pedido interno' },
  { value: 'outra', label: 'Outra' },
];
export const origemLabel = (o: Origem) => ORIGENS.find(x => x.value === o)?.label ?? o;

export type Marca = 'bmw' | 'mini' | 'motorrad';
export const MARCAS: { value: Marca; label: string }[] = [
  { value: 'bmw', label: 'BMW' },
  { value: 'mini', label: 'MINI' },
  { value: 'motorrad', label: 'Motorrad' },
];
export const marcaLabel = (m: Marca | null) => (m ? MARCAS.find(x => x.value === m)?.label ?? m : '');

export type TipoAuditoria = 'kaizen_n1' | 'kaizen_n2' | 'retail_standard' | 'pgo' | 'outra';
export const TIPOS_AUDITORIA: { value: TipoAuditoria; label: string }[] = [
  { value: 'kaizen_n1', label: 'Kaizen N1' },
  { value: 'kaizen_n2', label: 'Kaizen N2' },
  { value: 'retail_standard', label: 'Retail Standard' },
  { value: 'pgo', label: 'PGO+' },
  { value: 'outra', label: 'Outra' },
];
export const tipoAuditoriaLabel = (t: TipoAuditoria) => TIPOS_AUDITORIA.find(x => x.value === t)?.label ?? t;

/* ── Tipos ───────────────────────────────────────────────────────────────────── */

export interface Acao {
  id: string;
  titulo: string;
  descricao: string | null;
  tema: Tema;
  origem: Origem;
  local: string | null;
  marca: Marca | null;
  responsavel: string | null;
  gestora: string | null;
  prazo: string | null;           // 'AAAA-MM-DD'
  estado: Estado;
  prioridade: Prioridade;
  evidencia_exigida: boolean;
  evidencia_url: string | null;
  custo: number | null;
  auditoria_id: string | null;
  ocorrencia_id: string | null;
  fechada_em: string | null;
  ultimo_ponto_em: string;        // timestamptz
  criada_por: string | null;
  created_at: string;
  updated_at: string;
}

export interface Auditoria {
  id: string;
  data: string;
  tipo: TipoAuditoria;
  equipa: string;
  local: string | null;
  resultado: number | null;
  maturidade: string | null;
  obs: string | null;
  criada_por: string | null;
  created_at: string;
  updated_at: string;
}

export interface HistoricoItem {
  id: string;
  acao_id: string;
  tipo: 'criada' | 'estado' | 'responsavel' | 'prazo' | 'nota';
  de: string | null;
  para: string | null;
  texto: string | null;
  autor: string | null;
  created_at: string;
}

/* Ocorrência de Instalações, só o necessário para ligar e mostrar o estado. */
export interface OcorrenciaResumo { id: string; titulo: string; estado: string; zona: string | null }

/* ── Datas ───────────────────────────────────────────────────────────────────── */

export const hojeIso = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

/* Dias inteiros de `de` (AAAA-MM-DD ou ISO) até `ate` (AAAA-MM-DD). */
export function diasEntre(de: string, ate: string): number {
  const a = Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10));
  const b = Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

export const fmtDia = (iso: string | null) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

export const fmtEuro = (n: number | null) =>
  n == null ? '' : n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/* ── Regras ──────────────────────────────────────────────────────────────────── */

export const isAtrasada = (a: Acao, hoje: string) => isAtiva(a) && !!a.prazo && a.prazo < hoje;

/* Dias sem ponto de situação (data local do último ponto até hoje). */
export const diasSemPonto = (a: Acao, hoje: string) => Math.max(0, diasEntre(hojeIso(new Date(a.ultimo_ponto_em)), hoje));

export const isParada = (a: Acao, hoje: string) => isAtiva(a) && diasSemPonto(a, hoje) > DIAS_PARADA;

/* Ativa, a marca pede evidência e ainda não há ligação para ela. */
export const faltaEvidencia = (a: Acao) => isAtiva(a) && a.evidencia_exigida && !a.evidencia_url;

export interface Kpis { abertas: number; atrasadas: number; paradas: number; fechadasMes: number }

export function kpis(acoes: Acao[], hoje: string): Kpis {
  const mes = hoje.slice(0, 7);
  return {
    abertas: acoes.filter(isAtiva).length,
    atrasadas: acoes.filter(a => isAtrasada(a, hoje)).length,
    paradas: acoes.filter(a => isParada(a, hoje)).length,
    fechadasMes: acoes.filter(a => a.estado === 'fechada' && a.fechada_em?.slice(0, 7) === mes).length,
  };
}

/* Ordem de trabalho: atrasadas, depois paradas, prioridade, prazo mais próximo. */
export function ordenar(acoes: Acao[], hoje: string): Acao[] {
  const peso = (a: Acao) => (isAtrasada(a, hoje) ? 0 : isParada(a, hoje) ? 1 : 2);
  return [...acoes].sort((a, b) =>
    peso(a) - peso(b)
    || prioridadeDef(b.prioridade).rank - prioridadeDef(a.prioridade).rank
    || (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999')
    || a.created_at.localeCompare(b.created_at));
}

export type Foco = 'todas' | 'atrasadas' | 'paradas' | 'evidencia';

export interface Filtro {
  q: string;
  estado: Estado | 'ativas' | 'all';
  tema: Tema | 'all';
  gestora: string | 'all';
  responsavel: string | 'all';
  local: string | 'all';
  foco: Foco;
}

export const FILTRO_INICIAL: Filtro = { q: '', estado: 'ativas', tema: 'all', gestora: 'all', responsavel: 'all', local: 'all', foco: 'todas' };

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filtrar(acoes: Acao[], f: Filtro, hoje: string): Acao[] {
  const q = norm(f.q.trim());
  return acoes.filter(a => {
    if (f.estado === 'ativas' ? !isAtiva(a) : f.estado !== 'all' && a.estado !== f.estado) return false;
    if (f.tema !== 'all' && a.tema !== f.tema) return false;
    if (f.gestora !== 'all' && (a.gestora ?? '') !== f.gestora) return false;
    if (f.responsavel !== 'all' && (a.responsavel ?? '') !== f.responsavel) return false;
    if (f.local !== 'all' && (a.local ?? '') !== f.local) return false;
    if (f.foco === 'atrasadas' && !isAtrasada(a, hoje)) return false;
    if (f.foco === 'paradas' && !isParada(a, hoje)) return false;
    if (f.foco === 'evidencia' && !faltaEvidencia(a)) return false;
    if (q && !norm([a.titulo, a.descricao, a.responsavel, a.gestora, a.local].filter(Boolean).join(' ')).includes(q)) return false;
    return true;
  });
}

/* Valores distintos usados num campo (para filtros e sugestões), por ordem alfabética. */
export function valoresUsados(acoes: Acao[], campo: 'responsavel' | 'gestora' | 'local', extra: string[] = []): string[] {
  const s = new Set(extra.filter(Boolean));
  for (const a of acoes) { const v = a[campo]; if (v) s.add(v); }
  return [...s].sort((a, b) => a.localeCompare(b, 'pt', { sensitivity: 'base' }));
}

/* ── Supervisão ──────────────────────────────────────────────────────────────── */

export interface LinhaPessoa { nome: string; ativas: number; atrasadas: number; paradas: number; maisAntiga: number }

/* Ações ativas agrupadas por responsável ou gestora; quem mais atrasa primeiro. */
export function porPessoa(acoes: Acao[], campo: 'responsavel' | 'gestora', hoje: string): LinhaPessoa[] {
  const m = new Map<string, LinhaPessoa>();
  for (const a of acoes.filter(isAtiva)) {
    const nome = a[campo] ?? 'Sem ' + (campo === 'responsavel' ? 'responsável' : 'gestora');
    const l = m.get(nome) ?? { nome, ativas: 0, atrasadas: 0, paradas: 0, maisAntiga: 0 };
    l.ativas++;
    if (isAtrasada(a, hoje)) l.atrasadas++;
    if (isParada(a, hoje)) l.paradas++;
    l.maisAntiga = Math.max(l.maisAntiga, diasSemPonto(a, hoje));
    m.set(nome, l);
  }
  return [...m.values()].sort((a, b) => b.atrasadas - a.atrasadas || b.paradas - a.paradas || b.ativas - a.ativas || a.nome.localeCompare(b.nome, 'pt'));
}

export function porTema(acoes: Acao[], hoje: string): { tema: Tema; label: string; ativas: number; atrasadas: number }[] {
  return TEMAS.map(t => {
    const xs = acoes.filter(a => a.tema === t.value && isAtiva(a));
    return { tema: t.value, label: t.label, ativas: xs.length, atrasadas: xs.filter(a => isAtrasada(a, hoje)).length };
  }).filter(r => r.ativas > 0).sort((a, b) => b.ativas - a.ativas);
}

/* Evolução das auditorias com resultado: uma série por equipa (e tipo), por data. */
export function seriesAuditorias(auds: Auditoria[]): { chave: string; pontos: { data: string; resultado: number }[] }[] {
  const m = new Map<string, { data: string; resultado: number }[]>();
  for (const a of auds) {
    if (a.resultado == null) continue;
    const chave = `${a.equipa} · ${tipoAuditoriaLabel(a.tipo)}`;
    m.set(chave, [...(m.get(chave) ?? []), { data: a.data, resultado: Number(a.resultado) }]);
  }
  return [...m.entries()].map(([chave, pontos]) => ({ chave, pontos: pontos.sort((a, b) => a.data.localeCompare(b.data)) }))
    .sort((a, b) => a.chave.localeCompare(b.chave, 'pt'));
}

/* ── Formulários ─────────────────────────────────────────────────────────────── */

export interface AcaoForm {
  titulo: string; descricao: string; tema: Tema; origem: Origem; local: string; marca: Marca | '';
  responsavel: string; gestora: string; prazo: string; estado: Estado; prioridade: Prioridade;
  evidencia_exigida: boolean; evidencia_url: string; custo: string; auditoria_id: string; ocorrencia_id: string;
}

export const acaoFormVazio = (over: Partial<AcaoForm> = {}): AcaoForm => ({
  titulo: '', descricao: '', tema: 'outro', origem: 'pedido_interno', local: '', marca: '', responsavel: '', gestora: '',
  prazo: '', estado: 'aberta', prioridade: 'normal', evidencia_exigida: false, evidencia_url: '', custo: '',
  auditoria_id: '', ocorrencia_id: '', ...over,
});

export const formDeAcao = (a: Acao): AcaoForm => ({
  titulo: a.titulo, descricao: a.descricao ?? '', tema: a.tema, origem: a.origem, local: a.local ?? '', marca: a.marca ?? '',
  responsavel: a.responsavel ?? '', gestora: a.gestora ?? '', prazo: a.prazo ?? '', estado: a.estado, prioridade: a.prioridade,
  evidencia_exigida: a.evidencia_exigida, evidencia_url: a.evidencia_url ?? '', custo: a.custo == null ? '' : String(a.custo),
  auditoria_id: a.auditoria_id ?? '', ocorrencia_id: a.ocorrencia_id ?? '',
});

export const parseEuro = (s: string): number | null => {
  const t = s.replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

export function validarAcao(f: AcaoForm): string | null {
  if (!f.titulo.trim()) return 'Indica o título da ação.';
  if (!f.responsavel.trim() && f.estado !== 'cancelada') return 'Indica o responsável: sem dono, a ação não anda.';
  const c = parseEuro(f.custo);
  if (Number.isNaN(c) || (c != null && c < 0)) return 'O custo tem de ser um valor em euros.';
  if (f.evidencia_url.trim() && !/^https?:\/\//i.test(f.evidencia_url.trim())) return 'A evidência tem de ser uma ligação (http…).';
  if (f.estado === 'fechada' && f.evidencia_exigida && !f.evidencia_url.trim()) return 'Esta ação exige evidência: junta a ligação antes de a fechar.';
  return null;
}

const nul = (s: string) => (s.trim() ? s.trim() : null);

export const linhaDeForm = (f: AcaoForm) => ({
  titulo: f.titulo.trim(), descricao: nul(f.descricao), tema: f.tema, origem: f.origem, local: nul(f.local),
  marca: f.marca || null, responsavel: nul(f.responsavel), gestora: nul(f.gestora), prazo: f.prazo || null,
  estado: f.estado, prioridade: f.prioridade, evidencia_exigida: f.evidencia_exigida, evidencia_url: nul(f.evidencia_url),
  custo: parseEuro(f.custo), auditoria_id: f.auditoria_id || null, ocorrencia_id: f.ocorrencia_id || null,
});

export interface AuditoriaForm { data: string; tipo: TipoAuditoria; equipa: string; local: string; resultado: string; maturidade: string; obs: string }

export const auditoriaFormVazio = (hoje: string): AuditoriaForm =>
  ({ data: hoje, tipo: 'kaizen_n1', equipa: '', local: '', resultado: '', maturidade: '', obs: '' });

export const formDeAuditoria = (a: Auditoria): AuditoriaForm => ({
  data: a.data, tipo: a.tipo, equipa: a.equipa, local: a.local ?? '', resultado: a.resultado == null ? '' : String(a.resultado),
  maturidade: a.maturidade ?? '', obs: a.obs ?? '',
});

export function validarAuditoria(f: AuditoriaForm): string | null {
  if (!f.data) return 'Indica a data da auditoria.';
  if (!f.equipa.trim()) return 'Indica a equipa auditada.';
  if (f.resultado.trim()) {
    const n = Number(f.resultado.replace(',', '.').replace('%', ''));
    if (!Number.isFinite(n) || n < 0 || n > 100) return 'O resultado é uma percentagem entre 0 e 100.';
  }
  return null;
}

export const linhaDeAuditoria = (f: AuditoriaForm) => ({
  data: f.data, tipo: f.tipo, equipa: f.equipa.trim(), local: nul(f.local),
  resultado: f.resultado.trim() ? Number(f.resultado.replace(',', '.').replace('%', '')) : null,
  maturidade: nul(f.maturidade), obs: nul(f.obs),
});

/* ── Histórico (texto) ───────────────────────────────────────────────────────── */

export function historicoTexto(h: HistoricoItem): string {
  switch (h.tipo) {
    case 'criada': return 'Ação criada';
    case 'estado': return `Estado: ${h.de ? estadoDef(h.de as Estado).label : '—'} → ${h.para ? estadoDef(h.para as Estado).label : '—'}`;
    case 'responsavel': return `Responsável: ${h.de ?? '—'} → ${h.para ?? '—'}`;
    case 'prazo': return `Prazo: ${h.de ? fmtDia(h.de) : 'sem prazo'} → ${h.para ? fmtDia(h.para) : 'sem prazo'}`;
    default: return h.texto ?? '';
  }
}

/* ── Acesso a dados ──────────────────────────────────────────────────────────── */

const falha = (error: { message: string } | null, msg: string) => {
  if (error) throw new Error(/relation .* does not exist|schema cache/i.test(error.message)
    ? 'As tabelas da Qualidade ainda não existem na base de dados (migração por aplicar).'
    : `${msg}: ${error.message}`);
};

export async function listAcoes(): Promise<Acao[]> {
  const { data, error } = await supabase.from(T_ACOES).select('*').order('created_at', { ascending: false });
  falha(error, 'Erro ao carregar as ações');
  return (data ?? []).map(r => ({ ...r, custo: r.custo == null ? null : Number(r.custo) })) as Acao[];
}

export async function criarAcao(f: AcaoForm): Promise<void> {
  const { error } = await supabase.from(T_ACOES).insert(linhaDeForm(f));
  falha(error, 'Erro ao criar a ação');
}

export async function atualizarAcao(id: string, patch: Partial<ReturnType<typeof linhaDeForm>>): Promise<void> {
  const { error } = await supabase.from(T_ACOES).update(patch).eq('id', id);
  falha(error, 'Erro ao gravar a ação');
}

export async function apagarAcao(id: string): Promise<void> {
  const { error } = await supabase.from(T_ACOES).delete().eq('id', id);
  falha(error, 'Erro ao apagar a ação');
}

export async function listHistorico(acaoId: string): Promise<HistoricoItem[]> {
  const { data, error } = await supabase.from(T_HIST).select('*').eq('acao_id', acaoId).order('created_at', { ascending: false });
  falha(error, 'Erro ao carregar o histórico');
  return (data ?? []) as HistoricoItem[];
}

export async function adicionarPonto(acaoId: string, texto: string): Promise<void> {
  const { error } = await supabase.from(T_HIST).insert({ acao_id: acaoId, tipo: 'nota', texto: texto.trim() });
  falha(error, 'Erro ao gravar o ponto de situação');
}

export async function listAuditorias(): Promise<Auditoria[]> {
  const { data, error } = await supabase.from(T_AUD).select('*').order('data', { ascending: false });
  falha(error, 'Erro ao carregar as auditorias');
  return (data ?? []).map(r => ({ ...r, resultado: r.resultado == null ? null : Number(r.resultado) })) as Auditoria[];
}

export async function gravarAuditoria(id: string | null, f: AuditoriaForm): Promise<void> {
  const linha = linhaDeAuditoria(f);
  const { error } = id ? await supabase.from(T_AUD).update(linha).eq('id', id) : await supabase.from(T_AUD).insert(linha);
  falha(error, 'Erro ao gravar a auditoria');
}

export async function apagarAuditoria(id: string): Promise<void> {
  const { error } = await supabase.from(T_AUD).delete().eq('id', id);
  falha(error, 'Erro ao apagar a auditoria');
}

/* Ocorrências de Instalações para ligar (só quem vê esse tab as recebe; os outros, lista vazia). */
/** Ações que aparecem no tab Instalações (só leitura): tema Instalações ou ligadas a uma ocorrência. */
export const isDeInstalacoes = (a: Pick<Acao, 'tema' | 'ocorrencia_id'>) => a.tema === 'instalacoes' || !!a.ocorrencia_id;

/** Para o tab Instalações: a RLS deixa quem tem a chave 'instalacoes' ler só estas ações. */
export async function listAcoesInstalacoes(): Promise<Acao[]> {
  try {
    const { data, error } = await supabase.from(T_ACOES).select('*')
      .or('tema.eq.instalacoes,ocorrencia_id.not.is.null')
      .in('estado', ESTADOS_ATIVOS)
      .order('created_at', { ascending: false });
    if (error) return [];
    return (data ?? []).map(r => ({ ...r, custo: r.custo == null ? null : Number(r.custo) })) as Acao[];
  } catch {
    return []; // secção opcional: sem tabelas ou sem acesso, o tab Instalações segue sem ela
  }
}

export async function listOcorrenciasResumo(): Promise<OcorrenciaResumo[]> {
  const { data, error } = await supabase.from('instalacoes_ocorrencias').select('id, titulo, estado, zona').order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as OcorrenciaResumo[];
}
