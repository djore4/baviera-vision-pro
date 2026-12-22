/**
 * Sistema de notificações da plataforma (global).
 *  - audience 'all' → toda a gente; caso contrário uma tab key: só os perfis
 *    com acesso a essa área a veem (o gating é feito na app, via usePermissions);
 *    '@admin' → só os administradores.
 *  - recipient_email → dirigida a uma só pessoa (ex.: contrato atribuído).
 *  - link → caminho interno para onde a notificação leva ao clicar (hotlink).
 *  - o estado de "lido" é por utilizador (notification_reads), para o contador.
 * A base de dados impõe quem vê o quê (RLS); a interface repete a regra só para
 * filtrar o que já recebeu.
 */
import { supabase } from '@/integrations/supabase/client';

export interface Notification {
  id: string;
  title: string;
  body: string | null;
  audience: string;            // 'all', '@admin' ou uma tab key
  created_by: string | null;
  created_by_nome: string | null;
  created_at: string;
  /** Só esta pessoa a vê (null: vale o `audience`). Ausente em bases ainda não migradas. */
  recipient_email?: string | null;
  /** Caminho interno para abrir ao clicar. Ausente em bases ainda não migradas. */
  link?: string | null;
  /** Mensagem fixada no Painel (além do sino). Ausente em bases ainda não migradas. */
  painel?: boolean;
  /** A partir daqui deixa de aparecer no Painel (continua no sino). */
  expira_em?: string | null;
}

/** Audiência reservada aos administradores (avisos automáticos, ex.: um vendedor registou uma tarefa). */
export const ADMIN_AUDIENCE = '@admin';

/**
 * Só se seguem caminhos INTERNOS da aplicação ('/end-of-term?contrato=…'): nada de
 * endereços externos, '//host', 'javascript:' ou caminhos com espaços/quebras de linha.
 */
export function safeInternalLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const l = link.trim();
  return /^\/(?![/\\])\S*$/.test(l) ? l : null;
}

/** A notificação é para quem está autenticado? (repete a regra da RLS) */
export function isNotificationVisible(
  n: Pick<Notification, 'audience' | 'recipient_email'>,
  myEmail: string | null,
  canView: (tab: string) => boolean,
): boolean {
  if (n.recipient_email) return !!myEmail && n.recipient_email.toLowerCase() === myEmail.toLowerCase();
  if (n.audience === 'all') return true;
  return canView(n.audience);   // '@admin' e tabs: só quem tem acesso (o admin tem-no a tudo)
}

/** Para onde leva clicar: o link da notificação; senão a área a que se dirige; senão nada. */
export function notificationTarget(
  n: Pick<Notification, 'audience' | 'link'>,
  tabPath: (key: string) => string | null,
): string | null {
  const link = safeInternalLink(n.link);
  if (link) return link;
  if (n.audience === 'all' || n.audience === ADMIN_AUDIENCE) return null;
  return tabPath(n.audience);
}

export interface NewNotification {
  title: string;
  body?: string | null;
  audience?: string;
  created_by?: string | null;
  created_by_nome?: string | null;
  /** Mostrar também no Painel (ecrã inicial). */
  painel?: boolean;
  /** Fim da exibição no Painel (ISO). */
  expira_em?: string | null;
}

/** Máximo de notificações carregadas de uma vez (as mais recentes). */
const LIMITE = 500;

/**
 * Notificações de quem está autenticado, mais recentes primeiro. Não há prazo: uma notificação
 * só sai da lista quando a pessoa a apaga (notification_apagadas) ou o administrador a apaga para todos.
 */
export async function listNotifications(email?: string | null): Promise<Notification[]> {
  const [res, apagadas] = await Promise.all([
    supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(LIMITE),
    email ? listApagadas(email) : Promise.resolve(new Set<string>()),
  ]);
  if (res.error) throw res.error;
  return ((res.data ?? []) as Notification[]).filter(n => !apagadas.has(n.id));
}

/** Ids das notificações que este utilizador apagou (só para si). Vazio se a tabela não existir. */
export async function listApagadas(email: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('notification_apagadas' as never)
    .select('notification_id')
    .eq('user_email', email.toLowerCase());
  if (error) return new Set();
  return new Set(((data ?? []) as { notification_id: string }[]).map(r => r.notification_id));
}

/**
 * Apaga a notificação só para este utilizador (os outros continuam a vê-la). Idempotente.
 * ignoreDuplicates (ON CONFLICT DO NOTHING) é obrigatório: a tabela não dá UPDATE a ninguém e o
 * upsert normal (DO UPDATE) exige esse privilégio, mesmo sem conflito.
 */
export async function apagarParaMim(id: string, email: string): Promise<void> {
  const { error } = await supabase
    .from('notification_apagadas' as never)
    .upsert({ notification_id: id, user_email: email.toLowerCase() } as never,
      { onConflict: 'notification_id,user_email', ignoreDuplicates: true });
  if (error) throw new Error(error.code === '42P01' || error.code === 'PGRST205'
    ? 'Falta aplicar a migração das notificações na base de dados.' : error.message);
}

/** Ids das notificações já lidas por este utilizador. */
export async function listReadIds(email: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('notification_reads')
    .select('notification_id')
    .eq('user_email', email);
  if (error) return new Set();
  return new Set((data ?? []).map((r: { notification_id: string }) => r.notification_id));
}

/** Marca notificações como lidas para este utilizador (idempotente). */
export async function markRead(ids: string[], email: string): Promise<void> {
  if (ids.length === 0 || !email) return;
  const rows = ids.map(id => ({ notification_id: id, user_email: email }));
  await supabase.from('notification_reads').upsert(rows, { onConflict: 'notification_id,user_email' });
}

/** Envia uma notificação (apenas admin, gating na UI). */
export async function createNotification(input: NewNotification): Promise<Notification> {
  const base = {
    title: input.title,
    body: input.body ?? null,
    audience: input.audience ?? 'all',
    created_by: input.created_by ?? null,
    created_by_nome: input.created_by_nome ?? null,
  };
  const comPainel = input.painel ? { ...base, painel: true, expira_em: input.expira_em ?? null } : base;
  let res = await supabase.from('notifications').insert(comPainel).select().single();
  // Base ainda sem as colunas do Painel (migração por aplicar): a mensagem segue só para o sino.
  if (res.error && input.painel && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
    res = await supabase.from('notifications').insert(base).select().single();
  }
  if (res.error) throw res.error;
  return res.data as Notification;
}

/** Apaga a notificação para todos (administrador). */
export async function deleteNotification(id: string): Promise<void> {
  const { error } = await supabase.from('notifications').delete().eq('id', id);
  if (error) throw error;
}
