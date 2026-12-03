import { useEffect, useRef } from 'react';
import { useSeason } from './SeasonProvider';

/* Neve leve em canvas, em duas profundidades (flocos pequenos e lentos atrás, maiores
 * e mais rápidos à frente). Só desenha com a época ativa e sem `prefers-reduced-motion`,
 * e pára quando o separador está escondido. Não capta cliques. Pensada para o login
 * (ecrã de baixa densidade) — não usar em ecrãs de dados. */

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function Snowfall({ count = 70 }: { count?: number }) {
  const { xmas } = useSeason();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext?.('2d');
    if (!xmas || !canvas || !ctx || prefersReducedMotion()) return;

    let w = 0, h = 0, raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const flakes = Array.from({ length: count }, () => {
      const depth = Math.random();                       // 0 = longe, 1 = perto
      return {
        x: Math.random() * w, y: Math.random() * h,
        r: 0.8 + depth * 2.4, v: 0.25 + depth * 0.9,
        a: 0.25 + depth * 0.55, drift: Math.random() * Math.PI * 2, sway: 0.15 + depth * 0.35,
      };
    });

    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      // Branco só se vê no escuro; no tema claro usa um azul-gelo.
      const rgb = document.documentElement.classList.contains('dark') ? '255,255,255' : '110,160,220';
      for (const f of flakes) {
        f.y += f.v; f.drift += 0.012; f.x += Math.sin(f.drift) * f.sway;
        if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.8);
        g.addColorStop(0, `rgba(${rgb},${f.a})`);
        g.addColorStop(0.55, `rgba(${rgb},${f.a * 0.6})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 1.8, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [xmas, count]);

  if (!xmas) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 h-full w-full print:hidden" data-testid="snowfall" />;
}
