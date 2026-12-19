import type { ReactNode } from 'react';

/** "QoR" escreve-se assim, mesmo dentro de títulos em maiúsculas (CSS `uppercase`), que o
 *  mostrariam como "QOR". Envolve cada "QoR" de um texto num span `normal-case`. */
export function comQoR(t: ReactNode): ReactNode {
  if (typeof t !== 'string' || !t.includes('QoR')) return t;
  const partes = t.split('QoR');
  return partes.flatMap((p, i) => (i === 0 ? [p] : [<span key={i} className="normal-case">QoR</span>, p]));
}
