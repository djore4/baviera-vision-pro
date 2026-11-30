import { useEffect, useRef, useState } from 'react';
import { useXmasDecor } from '@/hooks/use-xmas-decor';

/* ── Decoração de Natal (montada uma vez, fora do AuthGate) ───────────────────
 *  · atributo data-season="xmas" no <html> (gancho para CSS);
 *  · faixa fina vermelha/verde no topo;
 *  · neve discreta em canvas — só em desktop e sem "reduzir movimento".
 * Tudo com pointer-events: none: nunca apanha cliques nem esconde dados.
 * Não toca nas cores semânticas nem nos gráficos.
 * ──────────────────────────────────────────────────────────────────────────── */

const MAX_FLAKES = 30;
const DESKTOP_QUERY = '(min-width: 768px)';
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

interface Flake { x: number; y: number; r: number; vy: number; drift: number; phase: number }

function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    resize();

    const flakes: Flake[] = Array.from({ length: MAX_FLAKES }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1 + Math.random() * 2,
      vy: 0.3 + Math.random() * 0.6,
      drift: 0.3 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
    }));

    let raf = 0;
    const frame = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      // Cinzento-azulado translúcido: visível em fundo claro e escuro.
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      for (const f of flakes) {
        f.y += f.vy;
        f.x += Math.sin(t / 1500 + f.phase) * f.drift;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const onVisibility = () => (document.hidden ? stop() : start());

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    start();
    return () => {
      stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="xmas-snow" />;
}

export function XmasDecor() {
  const { active } = useXmasDecor();
  const desktop = useMedia(DESKTOP_QUERY);
  const reduced = useMedia(REDUCED_QUERY);

  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.dataset.season = 'xmas';
    return () => { delete root.dataset.season; };
  }, [active]);

  if (!active) return null;
  return (
    <>
      <div aria-hidden className="xmas-stripe" />
      {desktop && !reduced && <Snow />}
    </>
  );
}
