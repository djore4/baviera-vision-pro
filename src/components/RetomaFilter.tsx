import type { ReactNode } from 'react';

/**
 * Filtros segmentados da coluna da esquerda (WIP, etc.). O segmento ativo fica
 * destacado, por isso o estado (incluindo "Todos") é sempre explícito, ao contrário
 * de botões soltos.
 */
export function SegmentedFilter<T>({ label, options, value, onChange, className = '', labelAction }: {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  /** Controlo compacto à direita do rótulo (aproveita a linha do título). */
  labelAction?: ReactNode;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex min-h-[20px] items-center justify-between gap-2">
        <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        {labelAction}
      </div>
      <div className="grid w-full gap-0.5 rounded-lg bg-muted p-0.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => {
          const active = value === o.value;
          return (
            <button
              key={o.label}
              type="button"
              onClick={() => onChange(o.value)}
              aria-pressed={active}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Tri-estado: null = Todos (sem filtro), true = sim/com, false = não/sem. */
export function TriStateFilter({ label, value, onChange, yes = 'Sim', no = 'Não', className, labelAction }: {
  label: string;
  value: boolean | null;
  onChange: (v: boolean | null) => void;
  yes?: string;
  no?: string;
  className?: string;
  labelAction?: ReactNode;
}) {
  return (
    <SegmentedFilter<boolean | null>
      label={label} className={className} value={value} onChange={onChange} labelAction={labelAction}
      options={[{ label: 'Todos', value: null }, { label: yes, value: true }, { label: no, value: false }]}
    />
  );
}

/** Filtro de retoma: apenas processos COM (true) ou SEM (false) retoma. */
export function RetomaFilter({ value, onChange, className = '', labelAction }: {
  value: boolean | null;
  onChange: (v: boolean | null) => void;
  className?: string;
  labelAction?: ReactNode;
}) {
  return <TriStateFilter label="Retoma" value={value} onChange={onChange} yes="Com" no="Sem" className={className} labelAction={labelAction} />;
}

/** Garantia de entrega (GAR / nGAR). */
export function GarantiaFilter({ value, onChange, className }: {
  value: 'GAR' | 'nGAR' | null;
  onChange: (v: 'GAR' | 'nGAR' | null) => void;
  className?: string;
}) {
  return (
    <SegmentedFilter<'GAR' | 'nGAR' | null>
      label="Garantia" className={className} value={value} onChange={onChange}
      options={[{ label: 'Todos', value: null }, { label: 'GAR', value: 'GAR' }, { label: 'nGAR', value: 'nGAR' }]}
    />
  );
}

/** Tipo de viatura (multi-seleção): sem nenhum escolhido = sem filtro. Mesmo estilo dos botões
 * do Período (azul quando ligado). */
export const TIPOS_VIATURA = ['VN', 'VD', 'RMK', 'VP'] as const;

export function TipoFilter({ value, onChange, className = '' }: {
  value: Set<string>;
  onChange: (v: Set<string>) => void;
  className?: string;
}) {
  const toggle = (t: string) => {
    const next = new Set(value);
    if (next.has(t)) next.delete(t); else next.add(t);
    onChange(next);
  };
  return (
    <div className={className}>
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Tipo</span>
      <div className="grid grid-cols-4 gap-1.5">
        {TIPOS_VIATURA.map(t => {
          const active = value.has(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => toggle(t)}
              aria-pressed={active}
              title={t === 'VP' ? 'VP conta para faturas, não para retails' : undefined}
              className={active ? 'rounded-md border border-primary bg-primary px-1 py-1.5 text-[11px] font-semibold text-primary-foreground' : 'rounded-md border border-border bg-background px-1 py-1.5 text-[11px] font-medium text-foreground hover:bg-accent'}
            >
              {t}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Estado do processo (multi-seleção): Carteira / Matrícula / Retail. Sem nenhum escolhido = sem
 * filtro; vários = união (mostra os que estão em qualquer um dos estados). Os valores guardados
 * não têm acento ('Matricula'). */
export const ESTADOS_VN = [
  { label: 'Carteira', value: 'Carteira' },
  { label: 'Matrícula', value: 'Matricula' },
  { label: 'Retail', value: 'Retail' },
] as const;

export function StatusFilter({ value, onChange, className = '' }: {
  value: Set<string>;
  onChange: (v: Set<string>) => void;
  className?: string;
}) {
  const toggle = (s: string) => {
    const next = new Set(value);
    if (next.has(s)) next.delete(s); else next.add(s);
    onChange(next);
  };
  return (
    <div className={className}>
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Estado</span>
      {/* flex-auto: cada botão cresce a partir da largura do próprio texto, para "Matrícula" não ser cortado */}
      <div className="flex gap-1.5">
        {ESTADOS_VN.map(e => {
          const active = value.has(e.value);
          return (
            <button
              key={e.value}
              type="button"
              onClick={() => toggle(e.value)}
              aria-pressed={active}
              className={`flex-auto whitespace-nowrap rounded-md border px-1 py-1.5 text-center text-[10px] ${active ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'border-border bg-background font-medium text-foreground hover:bg-accent'}`}
            >
              {e.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Características (BEV / QoR / M / MPA / GKL), no máximo três por linha: ligar um botão mostra só os que têm essa
 * característica; ligados vários, só os que têm todas. Desligado = sem filtro. Mesmo estilo
 * dos botões do Período (azul quando ligado). */
export function FlagsFilter({ flags, className = '' }: {
  flags: { label: string; value: boolean | null; onChange: (v: boolean | null) => void }[];
  className?: string;
}) {
  return (
    <div className={className}>
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Características</span>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(flags.length, 3)}, minmax(0, 1fr))` }}>
        {flags.map(f => {
          const active = f.value === true;
          return (
            <button
              key={f.label}
              type="button"
              onClick={() => f.onChange(active ? null : true)}
              aria-pressed={active}
              className={active ? 'rounded-md border border-primary bg-primary px-2 py-1.5 text-[11px] font-semibold text-primary-foreground' : 'rounded-md border border-border bg-background px-2 py-1.5 text-[11px] font-medium text-foreground hover:bg-accent'}
            >
              {f.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
