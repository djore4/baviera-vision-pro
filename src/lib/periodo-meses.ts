import { useSyncExternalStore } from 'react';

/* ── Período por meses (Negócio VN: Entregas e Produção) ──────────────────────
 * Uma faixa contígua de meses dentro de um ano: `de` e `ate` são meses 1–12,
 * inclusive. Por omissão o último mês possível é o mês atual (Produção); as
 * Entregas passam um limite mais à frente (`Limite`), até ao último mês com
 * entregas previstas na Carteira. Chaves de mês no formato 'AAAA/MM', como no resto da app.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface Faixa { ano: number; de: number; ate: number }

export const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const chave = (ano: number, mes: number) => `${ano}/${String(mes).padStart(2, '0')}`;

/** Último mês que se pode escolher (`mes` 1–12). */
export interface Limite { ano: number; mes: number }

/** O mês atual como limite (sem meses futuros). */
export const limiteHoje = (hoje: Date): Limite => ({ ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });

/** Limite a partir de uma chave 'AAAA/MM'. */
export const limiteDe = (k: string): Limite => ({ ano: Number(k.slice(0, 4)), mes: Number(k.slice(5, 7)) });

/** Último mês que se pode escolher no ano (12 antes do ano do limite, o mês do limite nesse ano, 0 depois). */
export function ultimoMes(ano: number, hoje: Date, lim: Limite = limiteHoje(hoje)): number {
  if (ano < lim.ano) return 12;
  if (ano > lim.ano) return 0;
  return lim.mes;
}

/** Corrige uma faixa para ficar dentro do ano e sem meses para lá do limite (pelo menos um mês).
 *  Uma faixa toda para lá do limite (ex.: Jan 2027 escolhido nas Entregas e visto na Produção) passa ao mês do limite. */
export function ajustar(f: Faixa, hoje: Date, lim: Limite = limiteHoje(hoje)): Faixa {
  if (f.ano > lim.ano || (f.ano === lim.ano && Math.min(f.de, f.ate) > lim.mes)) return { ano: lim.ano, de: lim.mes, ate: lim.mes };
  const ano = f.ano;
  const max = ultimoMes(ano, hoje, lim);
  let de = Math.max(1, Math.min(f.de, f.ate));
  let ate = Math.max(f.de, f.ate);
  ate = Math.min(Math.max(ate, 1), max);
  de = Math.min(de, ate);
  return { ano, de, ate };
}

/** Faixa de `a` a `b` (por qualquer ordem), em índices 0–11. */
export const entre = (ano: number, a: number, b: number): Faixa => ({ ano, de: Math.min(a, b) + 1, ate: Math.max(a, b) + 1 });

export const mesAtual = (hoje: Date): Faixa => ({ ano: hoje.getFullYear(), de: hoje.getMonth() + 1, ate: hoje.getMonth() + 1 });

/** Trimestre `t` (1–4) do ano, cortado no limite. */
export const trimestre = (ano: number, t: number, hoje: Date, lim?: Limite): Faixa =>
  ajustar({ ano, de: t * 3 - 2, ate: t * 3 }, hoje, lim);

export const trimestreAtual = (hoje: Date, lim?: Limite): Faixa =>
  trimestre(hoje.getFullYear(), Math.ceil((hoje.getMonth() + 1) / 3), hoje, lim);

/** Ano inteiro (cortado no limite). */
export const anoInteiro = (ano: number, hoje: Date, lim?: Limite): Faixa => ajustar({ ano, de: 1, ate: 12 }, hoje, lim);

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

/** `lim`: último mês que este sub-tab deixa escolher (por omissão o mês atual). O período guardado
 *  não é cortado: as Entregas podem estar em Jan 2027 e a Produção mostra o mês atual. */
export function usePeriodoNegocio(hoje: Date, lim?: Limite): [Faixa, (f: Faixa) => void] {
  const guardado = useSyncExternalStore(subscrever, () => atual);
  const faixa = guardado ? ajustar(guardado, hoje, lim) : mesAtual(hoje);
  const definir = (f: Faixa) => { atual = ajustar(f, hoje, lim); ouvintes.forEach(fn => fn()); };
  return [faixa, definir];
}

/** Só para os testes: volta ao mês atual. */
export function reporPeriodoNegocio() { atual = null; ouvintes.forEach(fn => fn()); }
