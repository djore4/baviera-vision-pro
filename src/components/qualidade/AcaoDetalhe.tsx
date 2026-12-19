import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, Pencil, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import {
  ESTADOS, adicionarPonto, diasSemPonto, estadoDef, faltaEvidencia, fmtDia, fmtEuro, historicoTexto, isAtrasada, listHistorico,
  marcaLabel, origemLabel, prioridadeDef, temaLabel, tipoAuditoriaLabel,
  type Acao, type Auditoria, type Estado, type HistoricoItem, type OcorrenciaResumo,
} from '@/lib/qualidade';

/* Painel lateral de uma ação: dados, mudança rápida de estado, pontos de situação e histórico. */

export function AcaoDetalhe({ acao, hoje, editavel, podeApagar, auditoria, ocorrencia, onClose, onEstado, onEditar, onApagar, onMudou }: {
  acao: Acao | null;
  hoje: string;
  editavel: boolean;
  podeApagar: boolean;
  auditoria: Auditoria | null;
  ocorrencia: OcorrenciaResumo | null;
  onClose: () => void;
  onEstado: (a: Acao, e: Estado) => Promise<void>;
  onEditar: (a: Acao) => void;
  onApagar: (a: Acao) => void;
  onMudou: () => void;
}) {
  const [hist, setHist] = useState<HistoricoItem[]>([]);
  const [aCarregar, setACarregar] = useState(false);
  const [ponto, setPonto] = useState('');
  const [aGravar, setAGravar] = useState(false);

  const carregar = useCallback(async (id: string) => {
    setACarregar(true);
    try { setHist(await listHistorico(id)); } catch (e) { toast.error((e as Error).message); } finally { setACarregar(false); }
  }, []);
  useEffect(() => { setPonto(''); setHist([]); if (acao) void carregar(acao.id); }, [acao?.id, acao?.updated_at, carregar]); // eslint-disable-line react-hooks/exhaustive-deps

  const gravarPonto = async () => {
    if (!acao || !ponto.trim()) return;
    setAGravar(true);
    try { await adicionarPonto(acao.id, ponto); setPonto(''); await carregar(acao.id); onMudou(); }
    catch (e) { toast.error((e as Error).message); } finally { setAGravar(false); }
  };

  const a = acao;
  return (
    <Sheet open={!!a} onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {a && (
          <div className="space-y-4">
            <div className="space-y-1 pr-6">
              <SheetTitle className="text-base">{a.titulo}</SheetTitle>
              <SheetDescription className="flex flex-wrap gap-1.5">
                <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', estadoDef(a.estado).cls)}>{estadoDef(a.estado).label}</span>
                <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', prioridadeDef(a.prioridade).cls)}>{prioridadeDef(a.prioridade).label}</span>
                {isAtrasada(a, hoje) && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-medium text-white">Atrasada</span>}
                {faltaEvidencia(a) && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-medium text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">Falta evidência</span>}
              </SheetDescription>
            </div>

            {a.descricao && <p className="whitespace-pre-wrap text-sm">{a.descricao}</p>}

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <Dado t="Responsável" v={a.responsavel ?? '—'} />
              <Dado t="Gestora" v={a.gestora ?? '—'} />
              <Dado t="Prazo" v={a.prazo ? fmtDia(a.prazo) : 'Sem prazo'} />
              <Dado t="Último ponto" v={`há ${diasSemPonto(a, hoje)} dia(s)`} />
              <Dado t="Tema" v={temaLabel(a.tema)} />
              <Dado t="Origem" v={origemLabel(a.origem)} />
              <Dado t="Local" v={[a.local, marcaLabel(a.marca)].filter(Boolean).join(' · ') || '—'} />
              {a.custo != null && <Dado t="Custo" v={fmtEuro(a.custo)} />}
              {auditoria && <Dado t="Auditoria" v={`${fmtDia(auditoria.data)} · ${tipoAuditoriaLabel(auditoria.tipo)} · ${auditoria.equipa}`} />}
              {a.ocorrencia_id && <Dado t="Instalações" v={ocorrencia ? `${ocorrencia.titulo} (${ocorrencia.estado})` : 'Ocorrência ligada'} />}
              {a.fechada_em && <Dado t="Fechada em" v={fmtDia(a.fechada_em)} />}
            </dl>
            {a.evidencia_url && (
              <a href={a.evidencia_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                <ExternalLink className="h-3.5 w-3.5" />Ver evidência
              </a>
            )}

            {editavel && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Mudar estado</p>
                <div className="flex flex-wrap gap-1.5">
                  {ESTADOS.map(e => (
                    <Button key={e.value} size="sm" variant={a.estado === e.value ? 'default' : 'outline'} className="h-7 px-2 text-xs"
                      disabled={a.estado === e.value} onClick={() => void onEstado(a, e.value)}>{e.label}</Button>
                  ))}
                </div>
              </div>
            )}

            {editavel && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Ponto de situação</p>
                <Textarea rows={2} value={ponto} onChange={e => setPonto(e.target.value)} placeholder="O que mudou, o que falta, de quem se está à espera…" />
                <Button size="sm" className="gap-1.5" disabled={!ponto.trim() || aGravar} onClick={gravarPonto}>
                  {aGravar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Registar
                </Button>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">Histórico</p>
              {aCarregar ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : hist.length === 0 ? (
                <p className="text-xs text-muted-foreground">Sem registos.</p>
              ) : (
                <ul className="space-y-2">
                  {hist.map(h => (
                    <li key={h.id} className={cn('rounded border px-2.5 py-1.5 text-xs', h.tipo === 'nota' ? 'bg-card' : 'bg-muted/40 text-muted-foreground')}>
                      <div className="whitespace-pre-wrap">{historicoTexto(h)}</div>
                      <div className="mt-0.5 text-[10px] text-muted-foreground">{new Date(h.created_at).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}{h.autor ? ` · ${h.autor}` : ''}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex gap-2 border-t pt-3">
              {editavel && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onEditar(a)}><Pencil className="h-4 w-4" />Editar</Button>}
              {podeApagar && <Button size="sm" variant="outline" className="gap-1.5 text-destructive" onClick={() => onApagar(a)}><Trash2 className="h-4 w-4" />Apagar</Button>}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

const Dado = ({ t, v }: { t: string; v: string }) => (
  <div className="min-w-0"><dt className="text-muted-foreground">{t}</dt><dd className="truncate font-medium" title={v}>{v}</dd></div>
);
