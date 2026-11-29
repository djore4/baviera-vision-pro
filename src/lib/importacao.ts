import { supabase } from '@/integrations/supabase/client';
import { fetchAll } from '@/lib/paginar';

/* ── Verificação antes de importar ────────────────────────────────────────────
 * Importar um ficheiro errado (outra sheet, um filtro esquecido no Excel) apaga ou
 * estraga dados bons sem aviso. Antes de gravar, comparamos o ficheiro com o que já
 * está na base de dados e mostramos o saldo: quantas linhas saem, quantas entram,
 * duplicados e quedas suspeitas. Funções puras; a página só as desenha.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Uma queda superior a esta fração das linhas atuais exige confirmação reforçada. */
export const LIMITE_QUEDA = 0.3;
/** Só se considera "queda suspeita" a partir deste volume (em tabelas pequenas é normal oscilar). */
export const MIN_PARA_QUEDA = 10;

export interface Duplicado { chave: string; vezes: number }

function duplicadosDe<T>(novas: T[], chave: (t: T) => string): { duplicados: Duplicado[]; semChave: number } {
  const contagem = new Map<string, number>();
  let semChave = 0;
  for (const n of novas) {
    const k = chave(n).trim();
    if (!k) { semChave++; continue; }
    contagem.set(k, (contagem.get(k) ?? 0) + 1);
  }
  const duplicados = [...contagem].filter(([, v]) => v > 1).map(([k, v]) => ({ chave: k, vezes: v }))
    .sort((a, b) => b.vezes - a.vezes);
  return { duplicados, semChave };
}

/* Snapshot: o ficheiro SUBSTITUI o que existe. */
export interface AnaliseSnapshot {
  modo: 'substituir';
  atuais: number;
  novas: number;
  /** novas − atuais (negativo = o ficheiro tem menos linhas). */
  saldo: number;
  /** Variação relativa (−0,4 = menos 40 %), ou null sem linhas atuais. */
  variacao: number | null;
  vazio: boolean;
  /** O ficheiro tem muito menos linhas do que a base de dados: pede confirmação reforçada. */
  quedaSuspeita: boolean;
  duplicados: Duplicado[];
  semChave: number;
}

export function analisarSnapshot<T>(atuais: number, novas: T[], chave: (t: T) => string): AnaliseSnapshot {
  const saldo = novas.length - atuais;
  const variacao = atuais > 0 ? saldo / atuais : null;
  return {
    modo: 'substituir', atuais, novas: novas.length, saldo, variacao,
    vazio: novas.length === 0,
    quedaSuspeita: atuais >= MIN_PARA_QUEDA && novas.length < atuais * (1 - LIMITE_QUEDA),
    ...duplicadosDe(novas, chave),
  };
}

/* Upsert: o ficheiro acrescenta e atualiza, nunca apaga. */
export interface AnaliseUpsert {
  modo: 'atualizar';
  existentes: number;
  linhas: number;
  novos: number;
  atualizados: number;
  /** Contratos que já estão na base de dados e NÃO vêm no ficheiro (ficam como estão). */
  ausentes: number;
  vazio: boolean;
  duplicados: Duplicado[];
  semChave: number;
}

export function analisarUpsert<T>(existentes: ReadonlySet<string>, novas: T[], chave: (t: T) => string): AnaliseUpsert {
  const chaves = new Set(novas.map(n => chave(n).trim()).filter(Boolean));
  let atualizados = 0;
  chaves.forEach(k => { if (existentes.has(k)) atualizados++; });
  return {
    modo: 'atualizar', existentes: existentes.size, linhas: novas.length,
    novos: chaves.size - atualizados, atualizados,
    ausentes: [...existentes].filter(k => !chaves.has(k)).length,
    vazio: novas.length === 0,
    ...duplicadosDe(novas, chave),
  };
}

/* ── Leitura do estado atual ─────────────────────────────────────────────────── */

export async function contarLinhas(tabela: 'angariacoes_vu'): Promise<number> {
  const { count, error } = await supabase.from(tabela).select('*', { count: 'exact', head: true });
  if (error) throw new Error(`Não foi possível contar as linhas atuais: ${error.message}`);
  return count ?? 0;
}

export async function contratosEotExistentes(): Promise<Set<string>> {
  const rows = await fetchAll<{ contrato: string }>((from, to) =>
    supabase.from('eot_contracts').select('contrato').order('contrato').range(from, to) as unknown as PromiseLike<{ data: { contrato: string }[] | null; error: { message: string } | null }>);
  return new Set(rows.map(r => r.contrato));
}
