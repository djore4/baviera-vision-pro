import { AlertTriangle } from 'lucide-react';
import type { AnaliseSnapshot, AnaliseUpsert } from '@/lib/importacao';

/* Saldo da importação (ver lib/importacao): o que entra, o que sai e o que merece desconfiança. */

const n = (v: number) => v.toLocaleString('pt-PT');
const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`;

function Linha({ rotulo, valor, tom }: { rotulo: string; valor: string; tom?: 'mau' | 'bom' }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className={`font-semibold tabular-nums ${tom === 'mau' ? 'text-destructive' : tom === 'bom' ? 'text-emerald-600' : 'text-foreground'}`}>{valor}</dd>
    </div>
  );
}

function Avisos({ a }: { a: { duplicados: { chave: string; vezes: number }[]; semChave: number } }) {
  if (!a.duplicados.length && !a.semChave) return null;
  return (
    <ul className="mt-2 space-y-1 text-[11px] text-amber-700 dark:text-amber-400">
      {a.duplicados.length > 0 && (
        <li>
          {a.duplicados.length} chave(s) repetida(s) no ficheiro, p. ex. {a.duplicados.slice(0, 3).map(d => `${d.chave} (×${d.vezes})`).join(', ')}.
        </li>
      )}
      {a.semChave > 0 && <li>{a.semChave} linha(s) sem identificador.</li>}
    </ul>
  );
}

export function ResumoImportacao({ analise }: { analise: AnaliseSnapshot | AnaliseUpsert }) {
  return (
    <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs" data-testid="resumo-importacao">
      {analise.modo === 'substituir' ? (
        <>
          <dl className="space-y-1">
            <Linha rotulo="Linhas atuais (serão apagadas)" valor={n(analise.atuais)} />
            <Linha rotulo="Linhas no ficheiro (entram)" valor={n(analise.novas)} />
            <Linha rotulo="Saldo" valor={`${analise.saldo > 0 ? '+' : ''}${n(analise.saldo)}${analise.variacao !== null ? ` (${pct(analise.variacao)})` : ''}`}
              tom={analise.saldo < 0 ? 'mau' : analise.saldo > 0 ? 'bom' : undefined} />
          </dl>
          {analise.vazio && analise.atuais > 0 && (
            <p className="mt-2 flex gap-1.5 font-medium text-destructive"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />O ficheiro não tem linhas: importar vai esvaziar a tabela.</p>
          )}
          {analise.quedaSuspeita && !analise.vazio && (
            <p className="mt-2 flex gap-1.5 font-medium text-destructive"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />O ficheiro tem muito menos linhas do que a base de dados. Confirma que é o ficheiro certo e completo.</p>
          )}
        </>
      ) : (
        <dl className="space-y-1">
          <Linha rotulo="Linhas no ficheiro" valor={n(analise.linhas)} />
          <Linha rotulo="Contratos novos" valor={n(analise.novos)} tom={analise.novos > 0 ? 'bom' : undefined} />
          <Linha rotulo="Contratos atualizados" valor={n(analise.atualizados)} />
          <Linha rotulo="Na base de dados e fora do ficheiro (ficam como estão)" valor={n(analise.ausentes)} />
        </dl>
      )}
      <Avisos a={analise} />
    </div>
  );
}
