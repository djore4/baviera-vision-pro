import { supabase } from '@/integrations/supabase/client';

/* ── Lembretes do Diário ─────────────────────────────────────────────────────
 * Cada utilizador agenda os seus lembretes (texto + data/hora). À hora marcada a
 * base de dados (pg_cron, a cada minuto) cria uma notificação só para essa pessoa:
 * aparece no sino e como notificação do sistema; os dispositivos subscritos ao
 * Web Push recebem-na também com a app fechada (edge function prospec-push).
 * A RLS garante que cada um só vê e mexe nos seus.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface Lembrete {
  id: string;
  user_email: string;
  texto: string;
  quando: string;
  disparado_em: string | null;
  created_at: string;
}

export const MIGRACAO_LEMBRETES = 'Os lembretes ainda não estão ativos na base de dados (migração por aplicar).';
const tabelaEmFalta = (e: { code?: string }) => e.code === '42P01' || e.code === 'PGRST205';

/** Os lembretes por disparar e os disparados nos últimos 7 dias (mais próximos primeiro). */
export async function listarLembretes(): Promise<{ lembretes: Lembrete[]; ativo: boolean }> {
  const desde = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
  const { data, error } = await supabase.from('lembretes')
    .select('id, user_email, texto, quando, disparado_em, created_at')
    .or(`disparado_em.is.null,disparado_em.gte.${desde}`)
    .order('quando', { ascending: true });
  if (error) {
    if (tabelaEmFalta(error)) return { lembretes: [], ativo: false };
    throw new Error(error.message);
  }
  return { lembretes: (data ?? []) as Lembrete[], ativo: true };
}

/** Valida o texto e a hora; devolve a mensagem de erro ou null. */
export function validarLembrete(texto: string, quando: Date | null, agora = new Date()): string | null {
  const t = texto.trim();
  if (!t) return 'Escreve o lembrete.';
  if (t.length > 300) return 'O lembrete tem no máximo 300 caracteres.';
  if (!quando || Number.isNaN(quando.getTime())) return 'Indica a data e a hora.';
  if (quando.getTime() <= agora.getTime()) return 'A hora tem de ser no futuro.';
  return null;
}

export async function criarLembrete(texto: string, quando: Date, email: string): Promise<void> {
  const { error } = await supabase.from('lembretes')
    .insert({ texto: texto.trim(), quando: quando.toISOString(), user_email: email.toLowerCase() });
  if (error) throw new Error(tabelaEmFalta(error) ? MIGRACAO_LEMBRETES : error.message);
}

export async function apagarLembrete(id: string): Promise<void> {
  const { error } = await supabase.from('lembretes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Valor para um <input type="datetime-local"> (hora local, sem segundos). */
export function paraInputLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Sugestões rápidas: daqui a 1 hora, amanhã às 9h, segunda às 9h. */
export function atalhos(agora = new Date()): { label: string; quando: Date }[] {
  const emUmaHora = new Date(agora.getTime() + 3600e3);
  emUmaHora.setSeconds(0, 0);
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 9, 0);
  const diasAteSegunda = ((8 - agora.getDay()) % 7) || 7;
  const segunda = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + diasAteSegunda, 9, 0);
  return [
    { label: 'Daqui a 1 h', quando: emUmaHora },
    { label: 'Amanhã 9h', quando: amanha },
    { label: 'Segunda 9h', quando: segunda },
  ];
}
