import { seasonalFlags } from '@/lib/seasonal';

/* ── Decoração de Natal ───────────────────────────────────────────────────────
 * Lógica pura (testável) que decide se a decoração de Natal está ativa.
 *
 * Janela: 1 a 31 de dezembro, de qualquer ano (vem de seasonalFlags().xmas —
 * não há datas fixas a lembrar de mudar em 2027). Usa o relógio local do
 * dispositivo; um separador aberto desde antes de 1/12 só muda ao recarregar.
 *
 * Três travões, por esta ordem:
 *  1. o cliente tem de ter `seasonal: true` na config (o Demo não);
 *  2. `?season=off` desliga e `?season=xmas` liga fora de época (para QA);
 *  3. a preferência pessoal (Definições → Aparência), ligada por omissão.
 *
 * Só decora o "chrome" (faixa, neve, logo, login). Nunca toca nas cores
 * semânticas (sucesso/erro/aviso) nem nos gráficos.
 * ──────────────────────────────────────────────────────────────────────────── */

export const XMAS_PREF_KEY = 'xmas_decor';
export const XMAS_PREF_EVENT = 'xmas-pref-change';

export type SeasonOverride = 'xmas' | 'off' | null;

/** Lê `?season=` da query string (a que vem antes do # do HashRouter). */
export function seasonOverride(search: string): SeasonOverride {
  try {
    const v = new URLSearchParams(search).get('season');
    return v === 'xmas' || v === 'off' ? v : null;
  } catch {
    return null;
  }
}

export interface XmasInputs {
  date?: Date;
  /** `client.seasonal` — o cliente aceita decoração sazonal. */
  clientEnabled: boolean;
  /** Preferência pessoal; ligada por omissão. */
  pref?: boolean;
  /** `window.location.search`. */
  search?: string;
}

/** O Natal está "em época" (ou forçado por `?season=xmas`) e o cliente permite-o?
 *  Serve para decidir se se mostra o interruptor nas Definições. */
export function xmasAvailable({ date = new Date(), clientEnabled, search = '' }: XmasInputs): boolean {
  if (!clientEnabled) return false;
  const o = seasonOverride(search);
  if (o === 'off') return false;
  return o === 'xmas' || seasonalFlags(date).xmas;
}

/** A decoração deve mostrar-se agora? */
export function xmasDecorActive(inputs: XmasInputs): boolean {
  return xmasAvailable(inputs) && (inputs.pref ?? true);
}

/* ── Preferência pessoal (localStorage, tolerante a falhas) ─────────────────── */

export function readXmasPref(): boolean {
  try {
    return window.localStorage.getItem(XMAS_PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeXmasPref(on: boolean): void {
  try {
    window.localStorage.setItem(XMAS_PREF_KEY, on ? 'on' : 'off');
  } catch {
    /* sem armazenamento: a escolha vale só até recarregar */
  }
  window.dispatchEvent(new Event(XMAS_PREF_EVENT));
}
