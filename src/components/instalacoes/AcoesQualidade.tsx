import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Lock } from 'lucide-react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { cn } from '@/lib/utils';
import {
  estadoDef, fmtDia, hojeIso, isAtrasada, listAcoesInstalacoes, ordenar, prioridadeDef, type Acao,
} from '@/lib/qualidade';

/* Ações da Qualidade sobre instalações, mostradas no tab Instalações só para leitura.
 * O controlo (estado, responsável, prazo, pontos de situação) é todo feito no tab Qualidade;
 * a RLS também não deixa escrever a quem só tem a chave 'instalacoes'. */
export function AcoesQualidade({ recarregar, ocorrencias, onVerOcorrencia }: {
  recarregar: number;
  ocorrencias: { id: string; titulo: string }[];
  onVerOcorrencia: (id: string) => void;
}) {
  const { canView } = usePermissions();
  const [acoes, setAcoes] = useState<Acao[]>([]);
  const hoje = hojeIso();
  useEffect(() => { let vivo = true; void listAcoesInstalacoes().then(a => { if (vivo) setAcoes(a); }); return () => { vivo = false; }; }, [recarregar]);
  const lista = useMemo(() => ordenar(acoes, hoje), [acoes, hoje]);
  if (lista.length === 0) return null;
  const podeAbrirQualidade = canView('qualidade');

  return (
    <section className="space-y-2" aria-labelledby="acoes-qualidade-titulo">
      <div className="flex flex-wrap items-center gap-2">
        <BadgeCheck className="h-4 w-4 text-primary" />
        <h2 id="acoes-qualidade-titulo" className="text-sm font-semibold">Ações da Qualidade</h2>
        <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">{lista.length}</span>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="h-3 w-3" />Só leitura · geridas no tab Qualidade</span>
        {podeAbrirQualidade && <Link to="/qualidade" className="ml-auto text-xs font-medium text-primary hover:underline">Abrir Qualidade</Link>}
      </div>
      <ul className="divide-y rounded-lg border bg-card" data-testid="acoes-qualidade">
        {lista.map(a => {
          const atrasada = isAtrasada(a, hoje);
          const oc = a.ocorrencia_id ? ocorrencias.find(o => o.id === a.ocorrencia_id) : null;
          return (
            <li key={a.id} className="flex items-start gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium">{a.titulo}</span>
                  <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium', estadoDef(a.estado).cls)}>{estadoDef(a.estado).label}</span>
                  {a.prioridade !== 'normal' && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium', prioridadeDef(a.prioridade).cls)}>{prioridadeDef(a.prioridade).label}</span>}
                </div>
                <div className="text-xs text-muted-foreground">
                  {[a.responsavel ?? 'Sem responsável', a.gestora && `acomp. ${a.gestora}`, a.local].filter(Boolean).join(' · ')}
                </div>
                {oc && (
                  <button type="button" onClick={() => onVerOcorrencia(oc.id)} className="mt-0.5 text-xs text-primary hover:underline">
                    Ocorrência: {oc.titulo}
                  </button>
                )}
              </div>
              <div className={cn('shrink-0 text-right text-xs tabular-nums', atrasada && 'font-semibold text-red-600 dark:text-red-400')}>
                {a.prazo ? fmtDia(a.prazo) : 'Sem prazo'}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
