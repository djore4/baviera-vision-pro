import { supabase } from '@/integrations/supabase/client';
import { calcPricing, tipoFlags, type PricingInputs } from '@/lib/demoPricing';
import { canonicalLocal } from '@/lib/locations';
import { AGENDA_LOCAL, carregarReservas, fimMs, type Reserva } from '@/lib/agenda';
import { formatMatricula } from '@/lib/viaturaFormat';

/* ── Atribuição quinzenal de viaturas (só administrador) ──────────────────────
 * Rotação equilibrada. Cada pessoa tem um SALDO: a soma, nas últimas JANELA quinzenas, da
 * diferença entre o valor (PVP) da viatura que teve e a média da equipa nessa quinzena. Saldo
 * negativo = tem sido prejudicada. A proposta dá as viaturas de maior valor a quem tem o saldo
 * mais baixo, evitando que alguém repita uma viatura que teve nessa janela. Ficar sem viatura
 * conta como valor 0, por isso quem ficou sem passa à frente na quinzena seguinte.
 * Empates (p. ex. na primeira quinzena): sorteio pela data de início e pelo número da tentativa.
 * "Voltar a propor" passa à tentativa seguinte, que também baralha saldos próximos (a menos de
 * TOLERANCIA €); quem está mais prejudicado do que isso nunca perde o lugar na fila.
 * ──────────────────────────────────────────────────────────────────────────── */

export const JANELA = 6;
export const DIAS_QUINZENA = 14;
/** Diferença de saldo (€) abaixo da qual duas pessoas podem trocar de lugar numa nova tentativa. */
export const TOLERANCIA = 5000;
/** Um empréstimo a cliente que ocupe pelo menos isto da quinzena tira a viatura do lote. */
const CLIENTE_MIN_MS = 48 * 3_600_000;

export interface Pessoa { id: string; nome: string; email: string | null; ativo: boolean }
export type TipoRegra = 'modelo' | 'tipologia' | 'valor_max';
export interface Regra { id: string; tipo: TipoRegra; valor: string }
export type Excecao = 'dentro' | 'fora';
export interface Linha {
  pessoa_id: string; chassis: string | null; matricula: string | null;
  descricao: string | null; valor: number; manual: boolean;
}
export interface Ronda { id: string; inicio: string; fim: string; notas: string | null; linhas: Linha[] }

export interface ViaturaParque {
  chassis: string; matricula: string | null; modelo: string | null; versao: string | null;
  tipologia: unknown; local: unknown; marca: unknown; estado_negocio: string | null;
  reserva_expira: string | null; inputs: unknown;
}

export interface ViaturaLote {
  chassis: string; matricula: string; descricao: string;
  /** PVP com IVA; sem preço no parque, a mediana das restantes (`estimado`). */
  valor: number; estimado: boolean;
  estado: 'livre' | 'fora' | 'ocupada';
  /** Porque está fora/ocupada. */
  motivo: string | null;
  /** Definida à mão (prevalece sobre as regras). */
  excecao: Excecao | null;
  /** Avisos que não a tiram do lote (reserva de venda, uso na Agenda). */
  avisos: string[];
}

/* ── Datas (AAAA-MM-DD, sem fusos) ─────────────────────────────────────────── */

const p2 = (n: number) => String(n).padStart(2, '0');
export const isoDia = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export function somaDiasIso(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const fmtDia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Período proposto: a seguir à última quinzena; sem nenhuma, a partir da segunda-feira desta semana. */
export function proximoPeriodo(rondas: Pick<Ronda, 'fim'>[], hoje: Date): { inicio: string; fim: string } {
  const ultima = rondas.map(r => r.fim).sort().pop();
  const inicio = ultima ? somaDiasIso(ultima, 1) : somaDiasIso(isoDia(hoje), -((hoje.getDay() + 6) % 7));
  return { inicio, fim: somaDiasIso(inicio, DIAS_QUINZENA - 1) };
}

/* ── Lote de viaturas ──────────────────────────────────────────────────────── */

const lista = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== 'string' || !v) return [];
  try { const p = JSON.parse(v); return Array.isArray(p) ? p.map(String) : [v]; } catch { return v.split(',').map(s => s.trim()); }
};
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function pvpDe(v: ViaturaParque): number | null {
  let i = v.inputs;
  if (typeof i === 'string') { try { i = JSON.parse(i); } catch { i = null; } }
  const inputs = (i ?? {}) as PricingInputs;
  if (!(Number(inputs.pvb) > 0)) return null;
  return Math.round(calcPricing(inputs, tipoFlags(lista(v.tipologia))).pvp);
}

function mediana(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export const textoRegra = (r: Pick<Regra, 'tipo' | 'valor'>): string =>
  r.tipo === 'modelo' ? `Modelo ${r.valor}`
    : r.tipo === 'tipologia' ? `Tipologia ${r.valor}`
      : `PVP acima de ${Number(r.valor).toLocaleString('pt-PT')} €`;

/** A regra apanha a viatura? Modelo: palavras inteiras em "modelo versão" ("M2" não apanha "M240i"). */
function regraAplica(r: Regra, v: ViaturaParque, pvp: number | null): boolean {
  if (r.tipo === 'valor_max') return pvp !== null && pvp > Number(r.valor);
  if (r.tipo === 'tipologia') return lista(v.tipologia).some(t => norm(t) === norm(r.valor));
  const alvo = norm(r.valor);
  return !!alvo && ` ${norm(`${v.modelo ?? ''} ${v.versao ?? ''}`)} `.includes(` ${alvo} `);
}

export function montarLote(
  viaturas: ViaturaParque[], regras: Regra[], excecoes: Record<string, Excecao>, reservas: Reserva[],
  inicio: string, fim: string, agora = new Date(), local = AGENDA_LOCAL,
): ViaturaLote[] {
  const doLocal = viaturas.filter(v => lista(v.local).some(l => (canonicalLocal(l) ?? l) === local)
    && !lista(v.marca).some(m => /motorrad/i.test(m)));
  const pvps = new Map(doLocal.map(v => [v.chassis, pvpDe(v)]));
  const med = mediana([...pvps.values()].filter((x): x is number => x !== null));
  const de = new Date(`${inicio}T00:00:00`).getTime();
  const ate = new Date(`${somaDiasIso(fim, 1)}T00:00:00`).getTime();

  return doLocal.map((v): ViaturaLote => {
    const pvp = pvps.get(v.chassis) ?? null;
    const excecao = excecoes[v.chassis] ?? null;
    const naAgenda = reservas.filter(r => r.chassis === v.chassis && Date.parse(r.inicio) < ate && fimMs(r) > de);
    const cliente = naAgenda.find(r => r.tipo === 'cliente'
      && Math.min(fimMs(r), ate) - Math.max(Date.parse(r.inicio), de) >= CLIENTE_MIN_MS);
    const regra = regras.find(r => regraAplica(r, v, pvp));

    let estado: ViaturaLote['estado'] = 'livre';
    let motivo: string | null = null;
    if (excecao === 'fora') { estado = 'fora'; motivo = 'Retirada à mão'; }
    else if (!excecao && v.estado_negocio === 'VU') { estado = 'fora'; motivo = 'Viatura usada (VU)'; }
    else if (!excecao && regra) { estado = 'fora'; motivo = textoRegra(regra); }
    else if (cliente) { estado = 'ocupada'; motivo = 'Emprestada a cliente na Agenda'; }

    const avisos: string[] = [];
    if (v.reserva_expira && Date.parse(v.reserva_expira) > agora.getTime()) avisos.push('Reservada para venda');
    const interno = naAgenda.find(r => r.tipo === 'interno');
    if (interno) avisos.push(`Na Agenda: ${interno.responsavel_nome}`);
    return {
      chassis: v.chassis, matricula: v.matricula ? formatMatricula(v.matricula) : '',
      descricao: [v.modelo, v.versao].filter(Boolean).join(' ') || v.chassis,
      valor: pvp ?? med, estimado: pvp === null, estado, motivo, excecao, avisos,
    };
  }).sort((a, b) => b.valor - a.valor || a.chassis.localeCompare(b.chassis));
}

/* ── Equilíbrio ────────────────────────────────────────────────────────────── */

/** As últimas JANELA quinzenas começadas antes de `inicio`, da mais recente para a mais antiga. */
export const rondasAnteriores = (rondas: Ronda[], inicio: string): Ronda[] =>
  rondas.filter(r => r.inicio < inicio).sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, JANELA);

export interface Equilibrio { saldo: number; media: number; quinzenas: number; semViatura: number; manuais: number; ultima: Linha | null }

export function equilibrio(anteriores: Ronda[], pessoaId: string): Equilibrio {
  const out: Equilibrio = { saldo: 0, media: 0, quinzenas: 0, semViatura: 0, manuais: 0, ultima: null };
  let soma = 0;
  for (const r of anteriores) {
    const l = r.linhas.find(x => x.pessoa_id === pessoaId);
    if (!l) continue; // não participou: não conta a favor nem contra
    out.saldo += l.valor - r.linhas.reduce((s, x) => s + x.valor, 0) / r.linhas.length;
    soma += l.valor;
    out.quinzenas++;
    if (!l.chassis) out.semViatura++;
    if (l.manual) out.manuais++;
    out.ultima ??= l;
  }
  out.saldo = Math.round(out.saldo);
  out.media = out.quinzenas ? Math.round(soma / out.quinzenas) : 0;
  return out;
}

/** Há quantas quinzenas teve esta viatura (1 = na anterior); null = não teve na janela. */
export function repetida(anteriores: Ronda[], pessoaId: string, chassis: string | null): number | null {
  const i = anteriores.findIndex(r => r.linhas.some(l => l.pessoa_id === pessoaId && l.chassis === chassis));
  return i < 0 ? null : i + 1;
}

/* ── Proposta ──────────────────────────────────────────────────────────────── */

/** Hash FNV-1a: sorteio dos empates, igual para a mesma quinzena e pessoa. */
function sorteio(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Afetação de custo mínimo (algoritmo húngaro); linhas ≤ colunas. Devolve a coluna de cada linha. */
export function afetar(custo: number[][]): number[] {
  const n = custo.length;
  if (!n) return [];
  const m = custo[0].length;
  const u = new Array<number>(n + 1).fill(0), v = new Array<number>(m + 1).fill(0);
  const p = new Array<number>(m + 1).fill(0), way = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = new Array<number>(m + 1).fill(Infinity);
    const usado = new Array<boolean>(m + 1).fill(false);
    do {
      usado[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (usado[j]) continue;
        const c = custo[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < min[j]) { min[j] = c; way[j] = j0; }
        if (min[j] < delta) { delta = min[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (usado[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

/**
 * Proposta para a quinzena: pessoa → chassis (null = não chegou para todos). `fixas` são as
 * escolhas trancadas pelo administrador, que a proposta respeita. `tentativa` 0 segue o saldo à
 * risca; as seguintes dão alternativas dentro da TOLERANCIA. Puro.
 */
export function propor(
  pessoas: Pick<Pessoa, 'id'>[], lote: Pick<ViaturaLote, 'chassis' | 'valor' | 'estado'>[], anteriores: Ronda[],
  inicio: string, fixas: Record<string, string | null> = {}, tentativa = 0,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const presas = new Set<string>();
  for (const p of pessoas) if (p.id in fixas) { out[p.id] = fixas[p.id]; if (fixas[p.id]) presas.add(fixas[p.id]!); }

  // Do mais prejudicado para o mais favorecido.
  const fila = pessoas.filter(p => !(p.id in fixas))
    .map(p => {
      const sorte = sorteio(`${inicio}:${p.id}${tentativa ? `:${tentativa}` : ''}`);
      const folga = tentativa ? (sorte / 2 ** 32) * TOLERANCIA : 0;
      return { id: p.id, saldo: equilibrio(anteriores, p.id).saldo + folga, sorte };
    })
    .sort((a, b) => a.saldo - b.saldo || a.sorte - b.sorte);
  const n = fila.length;
  if (!n) return out;
  const carros = lote.filter(v => v.estado === 'livre' && !presas.has(v.chassis));
  const colunas: { chassis: string | null; valor: number }[] = [...carros];
  while (colunas.length < n) colunas.push({ chassis: null, valor: 0 });

  // Peso n (mais prejudicado) … 1: maximizar Σ peso × valor dá a melhor viatura a quem tem o saldo
  // mais baixo. Repetir custa sempre mais do que todo o ganho possível, e repetir há pouco mais ainda.
  const max = Math.max(1, ...colunas.map(c => c.valor));
  const grande = n * (n + 1);
  const custo = fila.map((p, i) => colunas.map(c => {
    const ha = repetida(anteriores, p.id, c.chassis);
    return (ha ? grande * (ha === 1 ? 10 * JANELA : JANELA + 1 - ha) : 0) - (n - i) * (c.valor / max);
  }));
  afetar(custo).forEach((j, i) => { out[fila[i].id] = colunas[j].chassis; });
  return out;
}

/** Próxima proposta diferente da `atual`, a partir de `tentativa`; null se não houver alternativa. */
export function proporDiferente(
  atual: Record<string, string | null>, tentativa: number, ...args: [
    pessoas: Parameters<typeof propor>[0], lote: Parameters<typeof propor>[1], anteriores: Ronda[],
    inicio: string, fixas: Record<string, string | null>,
  ]
): { proposta: Record<string, string | null>; tentativa: number } | null {
  for (let t = tentativa; t < tentativa + 50; t++) {
    const proposta = propor(...args, t);
    if (args[0].some(p => !(p.id in atual) || proposta[p.id] !== atual[p.id])) return { proposta, tentativa: t };
  }
  return null;
}

/** Texto para enviar à equipa: só pessoa e viatura, sem valores nem saldos. */
export function textoEquipa(inicio: string, fim: string, linhas: { nome: string; viatura: string | null }[]): string {
  return [`Viaturas de ${fmtDia(inicio)} a ${fmtDia(fim)}`, '',
    ...linhas.map(l => `${l.nome}: ${l.viatura ?? 'sem viatura'}`)].join('\n');
}

/* ── Dados ─────────────────────────────────────────────────────────────────── */

export function erroAtribuicao(e: { code?: string; message?: string }): Error {
  if (e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205') return new Error('Falta aplicar a migração da atribuição de viaturas no Supabase.');
  if (e.code === '42501') return new Error('Só o administrador atribui viaturas.');
  if (e.code === '23P01') return new Error('As datas sobrepõem-se a outra quinzena já guardada.');
  if (e.code === '23505') return new Error('Já existe.');
  if (e.code === '23514') return new Error('Dados inválidos: confirma as datas e os valores.');
  return new Error(e.message || 'Erro ao gravar.');
}

export interface DadosAtribuicao {
  pessoas: Pessoa[]; regras: Regra[]; excecoes: Record<string, Excecao>; rondas: Ronda[]; viaturas: ViaturaParque[];
}

export async function carregarAtribuicao(): Promise<DadosAtribuicao> {
  const [pes, reg, exc, ron, via] = await Promise.all([
    supabase.from('atribuicao_pessoas').select('id, nome, email, ativo').order('nome'),
    supabase.from('atribuicao_regras').select('id, tipo, valor').order('created_at'),
    supabase.from('atribuicao_viaturas').select('chassis, estado'),
    // Linhas embebidas: uma resposta por quinzena, longe do limite de 1000 linhas do PostgREST.
    supabase.from('atribuicao_rondas')
      .select('id, inicio, fim, notas, linhas:atribuicao_linhas(pessoa_id, chassis, matricula, descricao, valor, manual)')
      .order('inicio', { ascending: false }),
    supabase.rpc('demos_viaturas'),
  ]);
  const erro = pes.error ?? reg.error ?? exc.error ?? ron.error ?? via.error;
  if (erro) throw erroAtribuicao(erro);
  return {
    pessoas: (pes.data ?? []) as Pessoa[],
    regras: (reg.data ?? []) as Regra[],
    excecoes: Object.fromEntries((exc.data ?? []).map(x => [x.chassis, x.estado as Excecao])),
    rondas: ((ron.data ?? []) as unknown as Ronda[]).map(r => ({ ...r, linhas: r.linhas.map(l => ({ ...l, valor: Number(l.valor) })) })),
    viaturas: (via.data ?? []) as unknown as ViaturaParque[],
  };
}

export const reservasDaQuinzena = (inicio: string, fim: string) =>
  carregarReservas(new Date(`${inicio}T00:00:00`), new Date(`${somaDiasIso(fim, 1)}T00:00:00`));

export async function guardarRonda(id: string | null, inicio: string, fim: string, notas: string, linhas: Linha[]): Promise<string> {
  const { data, error } = await supabase.rpc('atribuicao_guardar', {
    p_id: id as string, p_inicio: inicio, p_fim: fim, p_notas: notas, p_linhas: linhas as never,
  });
  if (error) throw erroAtribuicao(error);
  return data as string;
}

export async function apagarRonda(id: string): Promise<void> {
  const { error } = await supabase.from('atribuicao_rondas').delete().eq('id', id);
  if (error) throw erroAtribuicao(error);
}

/** Exceção da viatura; null volta às regras. */
export async function gravarExcecao(chassis: string, estado: Excecao | null): Promise<void> {
  const { error } = estado
    ? await supabase.from('atribuicao_viaturas').upsert({ chassis, estado, updated_at: new Date().toISOString() })
    : await supabase.from('atribuicao_viaturas').delete().eq('chassis', chassis);
  if (error) throw erroAtribuicao(error);
}

export async function adicionarRegra(tipo: TipoRegra, valor: string): Promise<void> {
  const { error } = await supabase.from('atribuicao_regras').insert({ tipo, valor: valor.trim() });
  if (error) throw erroAtribuicao(error);
}
export async function apagarRegra(id: string): Promise<void> {
  const { error } = await supabase.from('atribuicao_regras').delete().eq('id', id);
  if (error) throw erroAtribuicao(error);
}

export async function adicionarPessoa(nome: string): Promise<void> {
  const { error } = await supabase.from('atribuicao_pessoas').insert({ nome: nome.trim() });
  if (error) throw erroAtribuicao(error);
}
export async function ativarPessoa(id: string, ativo: boolean): Promise<void> {
  const { error } = await supabase.from('atribuicao_pessoas').update({ ativo }).eq('id', id);
  if (error) throw erroAtribuicao(error);
}
