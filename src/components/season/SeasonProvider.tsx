import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { client } from '@/clients';
import { forcedSeason, seasonalFlags } from '@/lib/seasonal';

/* ── Época festiva ────────────────────────────────────────────────────────────
 * Fonte única para a decoração de Natal. `xmas` só é verdadeiro quando a época está
 * ativa (1/12 a 6/1, ou ?season=xmas para pré-visualizar), o cliente não a desativou
 * (`client.seasonal === false`) e a pessoa não a desligou nas Definições.
 * Só decoração: nunca altera as cores da marca nem as semânticas (verde/vermelho = objetivo).
 * A preferência é por utilizador, em localStorage.
 * ──────────────────────────────────────────────────────────────────────────── */

const STORAGE_KEY = 'season.effects';

interface SeasonCtx {
  /** Época de Natal em curso, independentemente da preferência da pessoa. */
  xmasWindow: boolean;
  /** Decoração efetivamente ligada: janela + cliente + preferência. */
  xmas: boolean;
  enabled: boolean;
  setEnabled: (v: boolean) => void;
}

const Ctx = createContext<SeasonCtx>({ xmasWindow: false, xmas: false, enabled: true, setEnabled: () => {} });

const readEnabled = () => {
  try { return localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { return true; }
};

export function SeasonProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState(readEnabled);
  const xmasWindow = useMemo(
    () => client.seasonal !== false && seasonalFlags(new Date(), forcedSeason()).xmas,
    [],
  );

  const setEnabled = useCallback((v: boolean) => {
    setEnabledState(v);
    try { localStorage.setItem(STORAGE_KEY, v ? 'on' : 'off'); } catch { /* ignora */ }
  }, []);

  const value = useMemo(
    () => ({ xmasWindow, xmas: xmasWindow && enabled, enabled, setEnabled }),
    [xmasWindow, enabled, setEnabled],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSeason = () => useContext(Ctx);
