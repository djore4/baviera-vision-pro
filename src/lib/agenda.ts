import { supabase } from '@/integrations/supabase/client';
import { locaisDoPerfil } from '@/lib/locations';
import { nomeCurto } from '@/lib/nome';

/* ── Agenda de demos (Vendas VN) ──────────────────────────────────────────────
 * Grelha tempo × viatura: uma coluna por demo de Aveiro (matrícula e modelo); na
 * vertical os dias, um por baixo do outro, cada um partido em slots de 1 hora entre
 * HORA_INI e HORA_FIM. Cada reserva (tabela agenda_demos) guarda hora exata de início e fim
 * e é desenhada como uma barra em cada dia que toca, cortada ao horário visível.
 * Acesso pela matriz (tab 'agenda'): 'view' consulta, 'edit' cria/altera/apaga.
 * A base de dados recusa reservas sobrepostas na mesma viatura.
 * ──────────────────────────────────────────────────────────────────────────── */

export const AGENDA_LOCAL = 'Aveiro';
export const HORA_INI = 8;
export const HORA_FIM = 20;
export const SLOTS_DIA = HORA_FIM - HORA_INI;

export type TipoReserva = 'interno' | 'cliente';

export const TIPO_RESERVA: Record<TipoReserva, { label: string; bar: string; dot: string }> = {
  interno: { label: 'Utilização interna', bar: 'bg-sky-600 text-white hover:bg-sky-700', dot: 'bg-sky-600' },
  cliente: { label: 'Cliente', bar: 'bg-emerald-600 text-white hover:bg-emerald-700', dot: 'bg-emerald-600' },
};

export interface ViaturaAgenda {
  chassis: string;
  matricula: string | null;
  modelo: string | null;
  versao: string | null;
}

export interface Reserva {
  id: string;
  chassis: string;
  inicio: string; // ISO
  fim: string; // ISO
  tipo: TipoReserva;
  responsavel_nome: string;
  responsavel_email: string | null;
  cliente_nome: string | null;
  notas: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type ReservaInput = Pick<Reserva, 'chassis' | 'inicio' | 'fim' | 'tipo' | 'responsavel_nome' | 'responsavel_email' | 'cliente_nome' | 'notas'>;

export interface Responsavel { nome: string; email: string | null }

/* ── Geometria ─────────────────────────────────────────────────────────────── */

/** Meia-noite local do dia de `d`. */
export function inicioDoDia(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** `n` dias a partir de `d` (meia-noite local; atravessa a mudança de hora sem desvios). */
export function somaDias(d: Date, n: number): Date {
  const x = inicioDoDia(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Segunda-feira da semana de `d`. */
export function segundaDaSemana(d: Date): Date {
  const x = inicioDoDia(d);
  return somaDias(x, -((x.getDay() + 6) % 7));
}

export const isFimDeSemana = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** Data/hora do início do slot `slot` (0 = HORA_INI) do dia `dia`. */
export function slotParaData(dia: Date, slot: number): Date {
  const x = inicioDoDia(dia);
  x.setHours(HORA_INI + slot, 0, 0, 0);
  return x;
}

export interface Segmento {
  dia: number;   // índice do dia na janela
  de: number;    // horas desde HORA_INI (0…SLOTS_DIA)
  ate: number;   // idem, > de
  primeiro: boolean; // começa neste segmento (não vem do dia/horário anterior)
  ultimo: boolean;   // termina neste segmento
}

/** Partes de [inicio, fim) que caem no horário visível de cada um dos `dias`. */
export function segmentos(inicio: Date, fim: Date, dias: Date[]): Segmento[] {
  const out: Segmento[] = [];
  const s = inicio.getTime();
  const e = fim.getTime();
  dias.forEach((dia, i) => {
    const a = slotParaData(dia, 0).getTime();
    const b = slotParaData(dia, SLOTS_DIA).getTime();
    const x = Math.max(s, a);
    const y = Math.min(e, b);
    if (y <= x) return;
    out.push({ dia: i, de: (x - a) / 3_600_000, ate: (y - a) / 3_600_000, primeiro: s >= a, ultimo: e <= b });
  });
  return out;
}

/** Posição de `t` em horas desde HORA_INI no seu dia, ou null fora do horário. */
export function horaNoDia(t: Date): number | null {
  const h = t.getHours() + t.getMinutes() / 60;
  return h >= HORA_INI && h < HORA_FIM ? h - HORA_INI : null;
}

/** A reserva cobre o instante `t`? */
export const ativaEm = (r: Pick<Reserva, 'inicio' | 'fim'>, t: Date) =>
  Date.parse(r.inicio) <= t.getTime() && t.getTime() < Date.parse(r.fim);

/* ── Formatação ────────────────────────────────────────────────────────────── */

const p2 = (n: number) => String(n).padStart(2, '0');
export const fmtHora = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const fmtDiaHora = (d: Date) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${fmtHora(d)}`;
/** Valor para <input type="datetime-local">. */
export const paraInputLocal = (d: Date) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${fmtHora(d)}`;

export function duracao(inicio: Date, fim: Date): string {
  const min = Math.round((fim.getTime() - inicio.getTime()) / 60_000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  return [d ? `${d}d` : '', h ? `${h}h` : '', m ? `${m}min` : ''].filter(Boolean).join(' ') || '0min';
}

/** Mensagem legível de um erro do Supabase/Postgres ao gravar. */
export function erroReserva(e: { code?: string; message?: string } | null | undefined): string {
  if (!e) return 'Erro desconhecido.';
  if (e.code === '42501') return 'Sem permissão para alterar a agenda.';
  return e.message || 'Erro ao gravar a reserva.';
}

/* ── Dados ─────────────────────────────────────────────────────────────────── */

export async function carregarViaturasAgenda(local = AGENDA_LOCAL): Promise<ViaturaAgenda[]> {
  const { data, error } = await supabase.rpc('agenda_viaturas', { p_local: local });
  if (error) throw error;
  return (data ?? []) as ViaturaAgenda[];
}

export async function carregarReservas(de: Date, ate: Date): Promise<Reserva[]> {
  const { data, error } = await supabase.from('agenda_demos').select('*')
    .lt('inicio', ate.toISOString()).gt('fim', de.toISOString())
    .order('inicio', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Reserva[];
}

export async function gravarReserva(id: string | null, r: ReservaInput): Promise<void> {
  const { error } = id
    ? await supabase.from('agenda_demos').update(r).eq('id', id)
    : await supabase.from('agenda_demos').insert(r);
  if (error) throw new Error(erroReserva(error));
}

export async function apagarReserva(id: string): Promise<void> {
  const { error } = await supabase.from('agenda_demos').delete().eq('id', id);
  if (error) throw new Error(erroReserva(error));
}

/** Utilizadores da plataforma do local (responsáveis possíveis), por nome. */
export async function carregarResponsaveis(local = AGENDA_LOCAL): Promise<Responsavel[]> {
  const { data, error } = await supabase.from('app_users').select('nome, email, local');
  if (error) throw error;
  const rows = (data ?? []) as { nome: string | null; email: string | null; local: unknown }[];
  return responsaveisDoLocal(rows, local);
}

export function responsaveisDoLocal(rows: { nome: string | null; email: string | null; local: unknown }[], local = AGENDA_LOCAL): Responsavel[] {
  const vistos = new Set<string>();
  const out: Responsavel[] = [];
  for (const u of rows) {
    if (!locaisDoPerfil(u.local).includes(local)) continue;
    const nome = nomeCurto(u.nome, u.email);
    if (!nome) continue;
    const k = (u.email ?? nome).toLowerCase();
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ nome, email: u.email?.toLowerCase() ?? null });
  }
  return out.sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}
