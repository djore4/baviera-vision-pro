import { supabase } from '@/integrations/supabase/client';
import { locaisDoPerfil } from '@/lib/locations';
import { nomeCurto } from '@/lib/nome';

/* ── Agenda de demos (Vendas VN) ──────────────────────────────────────────────
 * Grelha viatura × tempo: uma linha por demo de Aveiro (matrícula e versão); no
 * topo os dias, cada um partido em slots de 1 hora entre HORA_INI e HORA_FIM. Cada reserva (tabela agenda_demos) guarda hora exata de início e fim
 * e é desenhada como uma barra em cada dia que toca, cortada ao horário visível.
 * Acesso pela matriz (tab 'agenda'): 'view' consulta, 'edit' cria/altera/apaga.
 * A base de dados recusa reservas sobrepostas na mesma viatura.
 * ──────────────────────────────────────────────────────────────────────────── */

export const AGENDA_LOCAL = 'Aveiro';
export const HORA_INI = 9;
export const HORA_FIM = 19;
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

/** Responsável possível de uma reserva. */
export interface Responsavel { nome: string; email: string | null }

/** Chave de uma pessoa: o email; sem email, o nome. */
export const chavePessoa = (p: { email: string | null; nome: string }) => p.email?.toLowerCase() || `nome:${p.nome}`;
export const chaveResponsavel = (r: Pick<Reserva, 'responsavel_email' | 'responsavel_nome'>) =>
  chavePessoa({ email: r.responsavel_email, nome: r.responsavel_nome });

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
  return responsaveisDoLocal((data ?? []) as UtilizadorAgenda[], local);
}

export interface UtilizadorAgenda { nome: string | null; email: string | null; local: unknown }

export function responsaveisDoLocal(rows: UtilizadorAgenda[], local = AGENDA_LOCAL): Responsavel[] {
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

/* ── Quem tem que carro ────────────────────────────────────────────────────────
 * "Ter carro" é ter uma utilização interna a decorrer: num empréstimo a cliente a
 * viatura está com o cliente, não com o vendedor. Uma viatura está livre quando
 * não tem nenhuma reserva (de qualquer tipo) a decorrer.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface EstadoParque {
  livres: { viatura: ViaturaAgenda; ate: Date | null }[]; // `ate`: início da próxima reserva conhecida
  ocupadas: { viatura: ViaturaAgenda; reserva: Reserva }[];
  comCarro: { pessoa: Responsavel; reserva: Reserva }[];
  semCarro: { pessoa: Responsavel; desde: Date | null; proxima: Reserva | null }[];
  /** Resumo por viatura: com quem está agora (null = livre) e a próxima reserva. Ocupadas
   *  primeiro; dentro de cada grupo, pela matrícula. */
  porViatura: { viatura: ViaturaAgenda; atual: Reserva | null; proxima: Reserva | null }[];
}

/** Estado no instante `t` para as `pessoas` dadas (normalmente a equipa VN). Puro. */
export function estadoParque(viaturas: ViaturaAgenda[], reservas: Reserva[], pessoas: Responsavel[], t: Date): EstadoParque {
  const ativas = reservas.filter(r => ativaEm(r, t));
  const ativaDaViatura = new Map(ativas.map(r => [r.chassis, r]));
  const futuras = reservas.filter(r => Date.parse(r.inicio) > t.getTime()).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));

  const livres: EstadoParque['livres'] = [];
  const ocupadas: EstadoParque['ocupadas'] = [];
  const porViatura: EstadoParque['porViatura'] = [];
  for (const v of viaturas) {
    const r = ativaDaViatura.get(v.chassis);
    const prox = futuras.find(f => f.chassis === v.chassis) ?? null;
    porViatura.push({ viatura: v, atual: r ?? null, proxima: prox });
    if (r) ocupadas.push({ viatura: v, reserva: r });
    else livres.push({ viatura: v, ate: prox ? new Date(prox.inicio) : null });
  }
  porViatura.sort((a, b) => Number(!a.atual) - Number(!b.atual)
    || (a.viatura.matricula || '~').localeCompare(b.viatura.matricula || '~', 'pt'));
  // Primeiro as que estão livres mais tempo.
  livres.sort((a, b) => (b.ate?.getTime() ?? Infinity) - (a.ate?.getTime() ?? Infinity));

  const internaDe = new Map<string, Reserva>();
  for (const r of ativas) if (r.tipo === 'interno') internaDe.set(chaveResponsavel(r), r);
  const comCarro: EstadoParque['comCarro'] = [];
  const semCarro: EstadoParque['semCarro'] = [];
  for (const p of pessoas) {
    const k = chavePessoa(p);
    const r = internaDe.get(k);
    if (r) { comCarro.push({ pessoa: p, reserva: r }); continue; }
    const minhas = reservas.filter(x => x.tipo === 'interno' && chaveResponsavel(x) === k);
    const anteriores = minhas.filter(x => Date.parse(x.fim) <= t.getTime());
    const desde = anteriores.length ? new Date(Math.max(...anteriores.map(x => Date.parse(x.fim)))) : null;
    const proxima = minhas.filter(x => Date.parse(x.inicio) > t.getTime()).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))[0] ?? null;
    semCarro.push({ pessoa: p, desde, proxima });
  }
  return { livres, ocupadas, comCarro, semCarro, porViatura };
}

/** Pessoas a mostrar na vista por pessoa: as da lista da agenda e quem tiver reservas, por nome. */
export function pessoasDaAgenda(lista: Responsavel[], reservas: Reserva[]): Responsavel[] {
  const out = new Map<string, Responsavel>();
  for (const p of lista) out.set(chavePessoa(p), p);
  for (const r of reservas) {
    const k = chaveResponsavel(r);
    if (!out.has(k)) out.set(k, { nome: r.responsavel_nome, email: r.responsavel_email });
  }
  return [...out.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}

/** Arredonda para baixo ao quarto de hora (momentos de troca/devolução). */
export function quartoDeHora(d: Date): Date {
  const x = new Date(d);
  x.setSeconds(0, 0);
  x.setMinutes(x.getMinutes() - (x.getMinutes() % 15));
  return x;
}

/** Passa a viatura de uma reserva a outro colega a partir de `momento` (até ao fim que ela tinha). */
export async function passarViatura(id: string, momento: Date, para: Responsavel): Promise<void> {
  const { error } = await supabase.rpc('agenda_passar', {
    p_id: id, p_momento: momento.toISOString(), p_nome: para.nome, p_email: para.email,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error('A troca ainda não existe na base de dados (migração por aplicar).');
    throw new Error(erroReserva(error));
  }
}

/** Devolve a viatura em `momento` (a reserva passa a terminar aí). */
export async function devolverViatura(id: string, momento: Date): Promise<void> {
  const { error } = await supabase.from('agenda_demos').update({ fim: momento.toISOString() }).eq('id', id);
  if (error) throw new Error(erroReserva(error));
}

/* ── Pessoas da agenda ─────────────────────────────────────────────────────────
 * Lista explícita de quem anda de demo (tabela agenda_pessoas), mantida só pelo
 * administrador. Define quem conta para "sem carro", as linhas da vista por pessoa
 * e os responsáveis possíveis. Vazia: os responsáveis são os utilizadores do local.
 * ──────────────────────────────────────────────────────────────────────────── */

export async function carregarPessoasAgenda(): Promise<Responsavel[]> {
  const { data, error } = await supabase.from('agenda_pessoas').select('email, nome').order('nome');
  if (error) throw error;
  return ((data ?? []) as { email: string; nome: string }[]).map(p => ({ nome: p.nome, email: p.email }));
}

export async function adicionarPessoaAgenda(p: { nome: string; email: string }): Promise<void> {
  const { error } = await supabase.from('agenda_pessoas').upsert({ email: p.email.trim().toLowerCase(), nome: p.nome.trim() });
  if (error) throw new Error(error.code === '42501' ? 'Só o administrador gere as pessoas da agenda.' : error.message);
}

export async function removerPessoaAgenda(email: string): Promise<void> {
  const { error } = await supabase.from('agenda_pessoas').delete().eq('email', email.toLowerCase());
  if (error) throw new Error(error.code === '42501' ? 'Só o administrador gere as pessoas da agenda.' : error.message);
}

/** Todos os utilizadores da plataforma com email (para o administrador escolher), por nome. */
export async function carregarUtilizadores(): Promise<{ nome: string; email: string; locais: string[] }[]> {
  const { data, error } = await supabase.from('app_users').select('nome, email, local');
  if (error) throw error;
  const vistos = new Set<string>();
  const out: { nome: string; email: string; locais: string[] }[] = [];
  for (const u of (data ?? []) as UtilizadorAgenda[]) {
    const email = u.email?.trim().toLowerCase();
    if (!email || vistos.has(email)) continue;
    vistos.add(email);
    out.push({ nome: nomeCurto(u.nome, email) || email, email, locais: locaisDoPerfil(u.local) });
  }
  return out.sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
}
