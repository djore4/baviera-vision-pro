import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  MESES_CURTOS, anoInteiro, ajustar, entre, iguais, mesAtual, rotuloFaixa, trimestre, trimestreAtual, ultimoMes, limiteHoje,
  type Faixa, type Limite,
} from '@/lib/periodo-meses';

/* ── Barra de meses (Negócio VN: Entregas e Produção) ─────────────────────────
 * Jan a Dez do ano escolhido, com o mês atual por omissão. Clicar num mês escolhe
 * só esse; arrastar pela barra estica a escolha (com efeito imediato nos gráficos);
 * as pontas de uma faixa agarram-se para a alargar ou encolher; Shift+clique estende
 * até ao mês clicado. Por baixo, os trimestres; em cima, atalhos para o mês,
 * trimestre e ano atuais e as setas para mudar de ano. Por omissão não se escolhem
 * meses futuros (Produção); com `limite` (Entregas) chega-se até esse mês e os meses
 * depois do atual mostram a previsão da Carteira.
 * ──────────────────────────────────────────────────────────────────────────── */

export function BarraMeses({ valor, onChange, anoMin, hoje, limite, acoes }: {
  valor: Faixa;
  onChange: (f: Faixa) => void;
  /** Primeiro ano com dados (a seta para trás para aí). */
  anoMin: number;
  hoje: Date;
  /** Último mês que se pode escolher (por omissão o mês atual). */
  limite?: Limite;
  /** Botões à direita (ex.: filtros, novo negócio). */
  acoes?: ReactNode;
}) {
  const anoHoje = hoje.getFullYear();
  const lim = limite ?? limiteHoje(hoje);
  const mesHoje = hoje.getMonth() + 1;
  const { ano } = valor;
  const max = ultimoMes(ano, hoje, lim); // 1–12
  const barra = useRef<HTMLDivElement>(null);
  const arrasto = useRef<{ ancora: number; ponta: number | null; mexeu: boolean; inicio: number } | null>(null);
  const [aArrastar, setAArrastar] = useState(false);

  const mudar = (f: Faixa) => { const a = ajustar(f, hoje, lim); if (!iguais(a, valor)) onChange(a); };

  const indice = (clientX: number) => {
    const r = barra.current?.getBoundingClientRect();
    if (!r || r.width === 0) return null;
    const i = Math.floor(((clientX - r.left) / r.width) * 12);
    return Math.max(0, Math.min(max - 1, i));
  };

  const baixar = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const i = indice(e.clientX);
    if (i === null) return;
    const de = valor.de - 1, ate = valor.ate - 1;
    const faixa = ate > de;
    let ancora = i;
    let ponta: number | null = null;
    if (e.shiftKey) ancora = de;
    else if (faixa && i === de) { ancora = ate; ponta = i; }
    else if (faixa && i === ate) { ancora = de; ponta = i; }
    arrasto.current = { ancora, ponta, mexeu: false, inicio: i };
    barra.current?.setPointerCapture?.(e.pointerId);
    setAArrastar(true);
    if (ponta === null) mudar(entre(ano, ancora, i));
  };

  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const a = arrasto.current;
    if (!a) return;
    const i = indice(e.clientX);
    if (i === null) return;
    if (i !== a.inicio) a.mexeu = true;
    if (a.mexeu || a.ponta === null) mudar(entre(ano, a.ancora, i));
  };

  const largar = () => {
    const a = arrasto.current;
    // Clique (sem arrastar) numa ponta de uma faixa: escolhe só esse mês.
    if (a && a.ponta !== null && !a.mexeu) mudar(entre(ano, a.ponta, a.ponta));
    arrasto.current = null;
    setAArrastar(false);
  };

  // Teclado: Enter/Espaço escolhem o mês; setas mudam de mês; Shift+setas esticam a faixa.
  const tecla = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const n = Math.max(0, Math.min(max - 1, i + passo));
    if (e.shiftKey) mudar(entre(ano, valor.de - 1 === i ? valor.ate - 1 : valor.de - 1, n));
    else mudar(entre(ano, n, n));
    barra.current?.querySelectorAll<HTMLButtonElement>('button[data-mes]')[n]?.focus();
  };

  const irAno = (y: number) => mudar({ ano: y, de: valor.de, ate: valor.ate });

  const atalhos: { label: string; f: Faixa }[] = [
    { label: 'Mês atual', f: mesAtual(hoje) },
    { label: 'Trimestre atual', f: trimestreAtual(hoje, lim) },
    { label: 'Ano atual', f: anoInteiro(anoHoje, hoje, lim) },
  ];
  const nMeses = valor.ate - valor.de + 1;

  return (
    <section aria-label="Período" className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center rounded-md border border-border">
          <button type="button" aria-label="Ano anterior" disabled={ano <= anoMin} onClick={() => irAno(ano - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-l-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => mudar(anoInteiro(ano, hoje, lim))} title={`Escolher o ano ${ano} inteiro`}
            className="h-8 px-2 text-sm font-bold tabular-nums hover:bg-muted">
            {ano}
          </button>
          <button type="button" aria-label="Ano seguinte" disabled={ano >= lim.ano} onClick={() => irAno(ano + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-r-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {/* Em ecrãs estreitos os atalhos descem para a segunda linha e as ações ficam ao lado do ano. */}
        <div className="order-last flex w-full flex-wrap items-center gap-x-3 gap-y-2 lg:order-none lg:w-auto lg:flex-1">
          <div className="flex items-center gap-1 whitespace-nowrap">
            {atalhos.map(({ label, f }) => {
              const ativo = iguais(f, valor);
              return (
                <button key={label} type="button" aria-pressed={ativo} onClick={() => mudar(f)}
                  className={cn('h-8 rounded-md px-2.5 text-xs font-semibold transition-colors',
                    ativo ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                  {label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            <span className="font-semibold text-foreground">{rotuloFaixa(valor)}</span>
            {nMeses > 1 && <> · {nMeses} meses</>}
          </p>
        </div>
        {acoes && <div className="ml-auto flex items-center gap-2">{acoes}</div>}
      </div>

      {/* Meses: arrastar estica a faixa (touch-action pan-y: o arrasto horizontal é da barra, o vertical faz scroll). */}
      <div ref={barra} role="group" aria-label={`Meses de ${ano}`}
        onPointerDown={baixar} onPointerMove={mover} onPointerUp={largar} onPointerCancel={largar}
        className={cn('relative grid select-none grid-cols-12 rounded-lg bg-muted/60 p-0.5', aArrastar ? 'cursor-grabbing' : 'cursor-pointer')}
        style={{ touchAction: 'pan-y' }}>
        {MESES_CURTOS.map((nome, i) => {
          const m = i + 1;
          const futuro = m > max;
          const dentro = m >= valor.de && m <= valor.ate;
          const inicio = m === valor.de, fim = m === valor.ate;
          const corrente = ano === anoHoje && m === mesHoje;
          // Depois do mês atual (só com `limite`): previsão da Carteira.
          const previsao = !futuro && (ano > anoHoje || (ano === anoHoje && m > mesHoje));
          return (
            <button key={nome} type="button" data-mes={m} disabled={futuro} aria-pressed={dentro}
              aria-label={`${nome}${futuro ? ' (futuro)' : previsao ? ' (previsão)' : ''}`}
              title={futuro ? (limite ? 'Sem entregas previstas na Carteira' : 'Mês futuro: ver a Carteira') : nMeses > 1 && (inicio || fim) ? 'Arrastar para alargar ou encolher' : previsao ? 'Mês futuro: entregas previstas na Carteira' : undefined}
              // Só o teclado chega aqui (detail 0); o rato e o toque tratam-se na barra.
              onClick={e => { if (e.detail === 0) mudar(entre(ano, i, i)); }}
              onKeyDown={e => tecla(e, i)}
              className={cn('relative h-9 text-xs font-semibold tabular-nums focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                dentro ? 'bg-primary text-primary-foreground' : futuro ? 'text-muted-foreground/40' : 'text-muted-foreground hover:bg-background hover:text-foreground',
                previsao && 'italic',
                dentro && inicio && 'rounded-l-md', dentro && fim && 'rounded-r-md', !dentro && 'rounded-md',
                futuro && 'cursor-not-allowed bg-[repeating-linear-gradient(135deg,transparent,transparent_4px,hsl(var(--border)/0.6)_4px,hsl(var(--border)/0.6)_5px)]')}>
              {nome}
              {corrente && <span aria-hidden className={cn('absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full', dentro ? 'bg-primary-foreground' : 'bg-primary')} />}
              {/* Pegas nas pontas de uma faixa */}
              {dentro && nMeses > 1 && inicio && <span aria-hidden className="absolute left-1 top-1/2 h-4 w-1 -translate-y-1/2 rounded-full bg-primary-foreground/60" />}
              {dentro && nMeses > 1 && fim && <span aria-hidden className="absolute right-1 top-1/2 h-4 w-1 -translate-y-1/2 rounded-full bg-primary-foreground/60" />}
            </button>
          );
        })}
      </div>

      {/* Trimestres, alinhados com os meses */}
      <div className="mt-1 grid grid-cols-4 gap-1 px-0.5">
        {[1, 2, 3, 4].map(t => {
          const futuro = t * 3 - 2 > max;
          const f = futuro ? null : trimestre(ano, t, hoje, lim);
          const ativo = !!f && iguais(f, valor);
          return (
            <button key={t} type="button" disabled={futuro} aria-pressed={ativo} onClick={() => f && mudar(f)}
              aria-label={`${t}.º trimestre`}
              className={cn('h-6 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-30',
                ativo ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              T{t}
            </button>
          );
        })}
      </div>
    </section>
  );
}
