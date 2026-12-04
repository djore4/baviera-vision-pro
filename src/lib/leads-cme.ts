import { supabase as typedClient } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ControlRecord } from '@/types/data';

/* ── Leads CME ────────────────────────────────────────────────────────────────
 * Lead CME = oportunidade que o concessionário abre na plataforma da BMW para ser adjudicada a
 * oferta de instalação da wallbox BMW. Controla-se a DATA DE ABERTURA por BEV: como os modelos
 * elétricos têm previsões de entrega diferentes, o bom procedimento é abrir a lead cerca de
 * LEAD_ANTECEDENCIA_MESES antes da entrega prevista (MÊS1 do registo, 'AAAA/M').
 *
 * A data fica na tabela leads_cme, chaveada pela ENC (e não em control_records: a importação do
 * Excel e o restauro apagam e reinserem as linhas). Ver a migração 20261203100000_leads_cme.sql.
 * ──────────────────────────────────────────────────────────────────────────── */

/* A tabela ainda não consta dos tipos gerados (types.ts): cliente sem tipos só para esta. */
const supabase = typedClient as unknown as SupabaseClient;
const TABLE = 'leads_cme';

/** Meses de antecedência com que se deve abrir a lead face à entrega prevista. */
export const LEAD_ANTECEDENCIA_MESES = 2;

/** Evento global emitido quando uma lead é gravada ou limpa (as listas recarregam). */
export const LEADS_CME_CHANGED_EVENT = 'leads-cme-changed';
const avisar = () => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LEADS_CME_CHANGED_EVENT)); };

/** Etiqueta e cores de cada estado da lead (tab Leads CME e tabelas de processos). */
export const ESTADO_LEAD: Record<EstadoLead, { label: string; cls: string }> = {
  atrasada: { label: 'Atrasada', cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300' },
  abrir: { label: 'Abrir agora', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  'sem-previsao': { label: 'Sem previsão', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300' },
  aguarda: { label: 'Ainda cedo', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' },
  aberta: { label: 'Aberta', cls: 'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300' },
};

/** Chave de cruzamento com leads_cme (igual à da BD: maiúsculas, sem espaços nas pontas). */
export const encKey = (enc: string | null | undefined) => (enc ?? '').trim().toUpperCase();

export interface LeadCme {
  enc: string;
  /** 'AAAA-MM-DD' */
  aberta_em: string;
  notas: string | null;
}

/** ENC → lead aberta. */
export type LeadsPorEnc = Map<string, LeadCme>;

/* Negócio fechado e ainda por entregar (mesma regra do Diário). */
const ABERTO = new Set(['Carteira', 'Matricula']);

/** BEV em carteira: as viaturas que podem ter Lead CME. */
export const isBevEmCarteira = (r: ControlRecord) => r.bev === 1 && ABERTO.has(r.status);

/** Mês previsto ('AAAA/M' ou 'AAAA/MM') → {ano, mes 1–12}; null se não estiver definido. */
export function parseMes(mes1: string | null | undefined): { ano: number; mes: number } | null {
  const m = (mes1 ?? '').trim().match(/^(\d{4})\/(\d{1,2})$/);
  if (!m) return null;
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 ? { ano: Number(m[1]), mes } : null;
}

/** Meses de calendário entre o mês de `hoje` e o mês previsto (negativo = mês já passado). */
export function mesesAteEntrega(mes1: string, hoje: Date): number | null {
  const p = parseMes(mes1);
  return p ? (p.ano - hoje.getFullYear()) * 12 + (p.mes - 1 - hoje.getMonth()) : null;
}

/** Primeiro dia a partir do qual a lead deve estar aberta (início do mês previsto − antecedência). */
export function abrirDesde(mes1: string): Date | null {
  const p = parseMes(mes1);
  return p ? new Date(p.ano, p.mes - 1 - LEAD_ANTECEDENCIA_MESES, 1) : null;
}

export type EstadoLead =
  | 'aberta'         // já tem data de abertura
  | 'atrasada'       // sem lead e a entrega prevista é este mês (ou já passou)
  | 'abrir'          // sem lead e já está na janela dos 2 meses: abrir agora
  | 'aguarda'        // sem lead, ainda cedo
  | 'sem-previsao';  // sem lead e sem mês de entrega previsto

export function estadoLead(r: Pick<ControlRecord, 'mes1'>, lead: LeadCme | undefined, hoje: Date): EstadoLead {
  if (lead) return 'aberta';
  const m = mesesAteEntrega(r.mes1, hoje);
  if (m === null) return 'sem-previsao';
  if (m <= 0) return 'atrasada';
  return m <= LEAD_ANTECEDENCIA_MESES ? 'abrir' : 'aguarda';
}

/** Ordem de urgência (menor = mais urgente) para ordenar a lista. */
export const URGENCIA: Record<EstadoLead, number> = { atrasada: 0, abrir: 1, 'sem-previsao': 2, aguarda: 3, aberta: 4 };

export interface ResumoLeads { total: number; atrasada: number; abrir: number; aguarda: number; semPrevisao: number; abertas: number }

export function resumoLeads(estados: EstadoLead[]): ResumoLeads {
  const n = (e: EstadoLead) => estados.filter(x => x === e).length;
  return {
    total: estados.length, atrasada: n('atrasada'), abrir: n('abrir'), aguarda: n('aguarda'),
    semPrevisao: n('sem-previsao'), abertas: n('aberta'),
  };
}

/** Dias entre a abertura da lead e o fim do mês de entrega previsto (informativo); null sem previsão. */
export function diasAntesDaEntrega(abertaEm: string, mes1: string): number | null {
  const p = parseMes(mes1);
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(abertaEm);
  if (!p || !d) return null;
  const fim = new Date(p.ano, p.mes, 0);
  const abertura = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
  return Math.round((fim.getTime() - abertura.getTime()) / 86_400_000);
}

/* ── Acesso a dados ─────────────────────────────────────────────────────────── */

/** Todas as leads abertas. Sem a tabela (migração por aplicar) ou com erro: null. */
export async function carregarLeadsCme(): Promise<LeadsPorEnc | null> {
  const { data, error } = await supabase.from(TABLE).select('enc, aberta_em, notas');
  if (error || !Array.isArray(data)) return null;
  return new Map((data as LeadCme[]).map(l => [l.enc, l]));
}

export async function gravarLeadCme(enc: string, abertaEm: string, notas?: string | null): Promise<void> {
  const k = encKey(enc);
  if (!k) throw new Error('A viatura não tem ENC: não é possível associar a lead.');
  const { error } = await supabase.from(TABLE)
    .upsert({ enc: k, aberta_em: abertaEm, notas: notas?.trim() || null }, { onConflict: 'enc' });
  if (error) throw new Error(error.message);
  avisar();
}

/** Remove a data (a lead deixa de constar como aberta). */
export async function limparLeadCme(enc: string): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('enc', encKey(enc));
  if (error) throw new Error(error.message);
  avisar();
}
