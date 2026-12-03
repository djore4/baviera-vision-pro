import { useSeason } from './SeasonProvider';

/* Fio de luzes pendurado na borda de cima do contentor (que tem de ser `relative`).
 * Puro CSS: um fio e três camadas de lâmpadas (ouro, vermelho, verde) que
 * piscam desfasadas — ver `.xmas-garland` em index.css. Não capta cliques. */
export function Garland({ onDark = false, fixed = false }: { onDark?: boolean; fixed?: boolean }) {
  const { xmas } = useSeason();
  if (!xmas) return null;
  return (
    <div
      aria-hidden
      data-testid="garland"
      className={`xmas-garland ${onDark ? 'xmas-garland--on-dark' : ''} ${fixed ? 'xmas-garland--fixed' : ''}`}
    >
      <i className="xmas-wire" />
      <i className="xmas-bulb xmas-gold" />
      <i className="xmas-bulb xmas-red" />
      <i className="xmas-bulb xmas-green" />
    </div>
  );
}
