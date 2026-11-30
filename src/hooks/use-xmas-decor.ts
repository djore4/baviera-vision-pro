import { useCallback, useSyncExternalStore } from 'react';
import { client } from '@/clients';
import {
  XMAS_PREF_EVENT,
  readXmasPref,
  writeXmasPref,
  xmasAvailable,
  xmasDecorActive,
} from '@/lib/xmas';

function subscribe(cb: () => void) {
  window.addEventListener(XMAS_PREF_EVENT, cb);
  window.addEventListener('storage', cb); // outro separador
  return () => {
    window.removeEventListener(XMAS_PREF_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

/** Estado da decoração de Natal: `active` (mostrar), `available` (está em época e
 *  o cliente permite — mostra-se o interruptor), `pref` e `setPref`. */
export function useXmasDecor() {
  const pref = useSyncExternalStore(subscribe, readXmasPref, () => true);
  const inputs = { clientEnabled: !!client.seasonal, pref, search: window.location.search };
  const setPref = useCallback((on: boolean) => writeXmasPref(on), []);
  return {
    active: xmasDecorActive(inputs),
    available: xmasAvailable(inputs),
    pref,
    setPref,
  };
}
