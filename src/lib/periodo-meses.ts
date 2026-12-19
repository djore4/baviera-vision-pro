import { useSyncExternalStore } from 'react';

/* ── Período por meses (Negócio VN: Entregas e Produção) ──────────────────────
 * Uma faixa contígua de meses dentro de um ano: `de` e `ate` são meses 1–12,
 * inclusive. Nunca há meses futuros (o futuro é a Carteira): o último mês
 * possível é o mês atual. Chaves de mês no formato 'AAAA/MM', como no resto da app.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface Faixa { ano: number; de: number; ate: number }

export const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const chave = (ano: number, mes: number) => `${ano}/${String(mes).padStart(2, '0')}`;

/** Último mês que se pode escolher no ano (12 nos anos passados, o mês atual no ano corrente, 0 no futuro). */
export function ultimoMes(ano: number, hoje: Date): number {
  const y = hoje.getFullYear();
  if (ano < y) return 12;
  if (ano > y) return 0;
  return hoje.getMonth() + 1;
}

/** Corrige uma faixa para ficar dentro do ano e sem meses futuros (pelo menos um mês). */
export function ajustar(f: Faixa, hoje: Date): Faixa {
  const ano = Math.min(f.ano, hoje.getFullYear());
  const max = ultimoMes(ano, hoje);
  let de = Math.max(1, Math.min(f.de, f.ate));
  let ate = Math.max(f.de, f.ate);
  ate = Math.min(Math.max(ate, 1), max);
  de = Math.min(de, ate);
  return { ano, de, ate };
}

/** Faixa de `a` a `b` (por qualquer ordem), em índices 0–11. */
export const entre = (ano: number, a: number, b: number): Faixa => ({ ano, de: Math.min(a, b) + 1, ate: Math.max(a, b) + 1 });

export const mesAtual = (hoje: Date): Faixa => ({ ano: hoje.getFullYear(), de: hoje.getMonth() + 1, ate: hoje.getMonth() + 1 });

/** Trimestre `t` (1–4) do ano, cortado no mês atual. */
export const trimestre = (ano: number, t: number, hoje: Date): Faixa =>
  ajustar({ ano, de: t * 3 - 2, ate: t * 3 }, hoje);

export const trimestreAtual = (hoje: Date): Faixa =>
  trimestre(hoje.getFullYear(), Math.ceil((hoje.getMonth() + 1) / 3), hoje);

/** Ano inteiro (até ao mês atual, no ano corrente). */
export const anoInteiro = (ano: number, hoje: Date): Faixa => ajustar({ ano, de: 1, ate: 12 }, hoje);

export const iguais = (a: Faixa, b: Faixa) => a.ano === b.ano && a.de === b.de && a.ate === b.ate;

/** Meses da faixa, 'AAAA/MM', por ordem. */
export function mesesDaFaixa(f: Faixa): string[] {
  const out: string[] = [];
  for (let m = f.de; m <= f.ate; m++) out.push(chave(f.ano, m));
  return out;
}

/** "Dez 2026", "Out – Dez 2026". */
export function rotuloFaixa(f: Faixa): string {
  return f.de === f.ate
    ? `${MESES_CURTOS[f.de - 1]} ${f.ano}`
    : `${MESES_CURTOS[f.de - 1]} – ${MESES_CURTOS[f.ate - 1]} ${f.ano}`;
}

/* ── Período partilhado pelos sub-tabs Entregas e Produção ────────────────────
 * Ao trocar de sub-tab o período mantém-se (e ao voltar ao tab na mesma sessão). */

let atual: Faixa | null = null;
const ouvintes = new Set<() => void>();
const subscrever = (fn: () => void) => { ouvintes.add(fn); return () => { ouvintes.delete(fn); }; };

export function usePeriodoNegocio(hoje: Date): [Faixa, (f: Faixa) => void] {
  const guardado = useSyncExternalStore(subscrever, () => atual);
  const faixa = guardado ? ajustar(guardado, hoje) : mesAtual(hoje);
  const definir = (f: Faixa) => { atual = ajustar(f, hoje); ouvintes.forEach(fn => fn()); };
  return [faixa, definir];
}

/** Só para os testes: volta ao mês atual. */
export function reporPeriodoNegocio() { atual = null; ouvintes.forEach(fn => fn()); }
