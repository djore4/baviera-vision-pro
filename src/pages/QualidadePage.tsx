import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardCheck, Clock, FileWarning, ListChecks, Loader2, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, Trash2, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { SubTabsHeader, SubTabsNav, type SubTabItem } from '@/components/SubTabs';
import { AcaoDialog } from '@/components/qualidade/AcaoDialog';
import { AcaoDetalhe } from '@/components/qualidade/AcaoDetalhe';
import { AuditoriaDialog } from '@/components/qualidade/AuditoriaDialog';
import { usePermissions } from '@/contexts/PermissionsContext';
import { client } from '@/clients';
import { locaisDoGrupo } from '@/lib/locations';
import { cn } from '@/lib/utils';
import {
  DIAS_PARADA, ESTADOS, FILTRO_INICIAL, TEMAS,
  acaoFormVazio, apagarAcao, apagarAuditoria, atualizarAcao, auditoriaFormVazio, criarAcao, diasSemPonto, estadoDef, faltaEvidencia,
  filtrar, fmtDia, formDeAcao, formDeAuditoria, gravarAuditoria, hojeIso, isAtiva, isAtrasada, isParada, kpis, linhaDeForm,
  listAcoes, listAuditorias, listOcorrenciasResumo, ordenar, porPessoa, porTema, prioridadeDef, seriesAuditorias, temaLabel,
  tipoAuditoriaLabel, valoresUsados,
  type Acao, type AcaoForm, type Auditoria, type AuditoriaForm, type Estado, type Filtro, type Foco, type OcorrenciaResumo,
} from '@/lib/qualidade';

/* ── Tab Qualidade (Transversal) ──────────────────────────────────────────────
 * Gestão das ações de qualidade e melhoria contínua que antes andavam por email
 * (não conformidades do Retail Standard, auditorias Kaizen, SST, resíduos, imagem,
 * compras, formação, pedidos de indicadores). Três vistas:
 *  · Ações: o trabalho do dia a dia (quem gere regista, muda estados e dá pontos de situação);
 *  · Auditorias: resultado e maturidade por equipa ao longo do tempo;
 *  · Supervisão: onde estão os atrasos, por responsável, por gestora e por tema.
 * 'view' consulta; 'edit' regista e altera; apagar é só do administrador.
 * ──────────────────────────────────────────────────────────────────────────── */

type Vista = 'acoes' | 'auditorias' | 'supervisao';

export default function QualidadePage() {
  const { canEdit, isAdmin } = usePermissions();
  const editavel = canEdit('qualidade');
  const hoje = hojeIso();

  const [vista, setVista] = useState<Vista>('acoes');
  const [acoes, setAcoes] = useState<Acao[]>([]);
  const [auditorias, setAuditorias] = useState<Auditoria[]>([]);
  const [ocorrencias, setOcorrencias] = useState<OcorrenciaResumo[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_INICIAL);

  const [selId, setSelId] = useState<string | null>(null);
  const [form, setForm] = useState<{ id: string | null; inicial: AcaoForm } | null>(null);
  const [audForm, setAudForm] = useState<{ id: string | null; inicial: AuditoriaForm } | null>(null);
  const [aApagar, setAApagar] = useState<{ tipo: 'acao' | 'auditoria'; id: string; nome: string } | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const [a, au, oc] = await Promise.all([listAcoes(), listAuditorias(), listOcorrenciasResumo()]);
      setAcoes(a); setAuditorias(au); setOcorrencias(oc); setErro(null);
    } catch (e) { setErro((e as Error).message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const resumo = useMemo(() => kpis(acoes, hoje), [acoes, hoje]);
  const lista = useMemo(() => ordenar(filtrar(acoes, filtro, hoje), hoje), [acoes, filtro, hoje]);
  const gestoras = useMemo(() => valoresUsados(acoes, 'gestora', client.qualidadeGestoras ?? []), [acoes]);
  const responsaveis = useMemo(() => valoresUsados(acoes, 'responsavel'), [acoes]);
  const locais = useMemo(() => valoresUsados(acoes, 'local', locaisDoGrupo()), [acoes]);
  const equipas = useMemo(() => [...new Set(auditorias.map(a => a.equipa))].sort((a, b) => a.localeCompare(b, 'pt')), [auditorias]);
  const sel = acoes.find(a => a.id === selId) ?? null;

  const abrirFoco = (foco: Foco) => { setVista('acoes'); setFiltro({ ...FILTRO_INICIAL, foco }); };

  const gravarAcao = async (f: AcaoForm) => {
    if (form?.id) await atualizarAcao(form.id, linhaDeForm(f)); else await criarAcao(f);
    toast.success(form?.id ? 'Ação gravada.' : 'Ação criada.');
    setForm(null);
    await carregar();
  };

  const mudarEstado = async (a: Acao, e: Estado) => {
    if (e === 'fechada' && a.evidencia_exigida && !a.evidencia_url) {
      toast.error('Esta ação exige evidência: edita-a e junta a ligação antes de a fechar.');
      return;
    }
    try { await atualizarAcao(a.id, { estado: e }); await carregar(); toast.success(`Estado: ${estadoDef(e).label}`); }
    catch (err) { toast.error((err as Error).message); }
  };

  const confirmarApagar = async () => {
    if (!aApagar) return;
    try {
      if (aApagar.tipo === 'acao') { await apagarAcao(aApagar.id); setSelId(null); } else await apagarAuditoria(aApagar.id);
      toast.success('Apagado.');
      await carregar();
    } catch (e) { toast.error((e as Error).message); } finally { setAApagar(null); }
  };

  const itens: SubTabItem[] = [
    { key: 'acoes', label: 'Ações', Icone: ListChecks, badge: resumo.atrasadas, badgeTitulo: `${resumo.atrasadas} atrasada(s)` },
    { key: 'auditorias', label: 'Auditorias', Icone: ClipboardCheck },
    { key: 'supervisao', label: 'Supervisão', Icone: UserCheck },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-4 animate-fade-in">
      <SubTabsHeader
        titulo="Qualidade"
        nav={<SubTabsNav label="Vistas da Qualidade" itens={itens} atual={vista} onSelect={k => setVista(k as Vista)} />}
        descricao="Ações de qualidade e melhoria contínua: dono, prazo e ponto de situação."
        acoes={<>
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Atualizar" onClick={() => void carregar()}><RefreshCw className="h-4 w-4" /></Button>
          {editavel && vista !== 'auditorias' && (
            <Button size="sm" className="h-8 gap-1.5" aria-label="Nova ação" onClick={() => setForm({ id: null, inicial: acaoFormVazio() })}>
              <Plus className="h-4 w-4" /><span className="hidden sm:inline">Nova ação</span>
            </Button>
          )}
          {editavel && vista === 'auditorias' && (
            <Button size="sm" className="h-8 gap-1.5" aria-label="Nova auditoria" onClick={() => setAudForm({ id: null, inicial: auditoriaFormVazio(hoje) })}>
              <Plus className="h-4 w-4" /><span className="hidden sm:inline">Nova auditoria</span>
            </Button>
          )}
        </>}
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi titulo="Abertas" valor={resumo.abertas} Icone={ListChecks} onClick={() => abrirFoco('todas')} ativo={vista === 'acoes' && filtro.foco === 'todas'} />
        <Kpi titulo="Atrasadas" valor={resumo.atrasadas} Icone={AlertTriangle} tom="red" onClick={() => abrirFoco('atrasadas')} ativo={vista === 'acoes' && filtro.foco === 'atrasadas'} />
        <Kpi titulo={`Paradas há +${DIAS_PARADA} dias`} valor={resumo.paradas} Icone={Clock} tom="amber" onClick={() => abrirFoco('paradas')} ativo={vista === 'acoes' && filtro.foco === 'paradas'} />
        <Kpi titulo="Fechadas este mês" valor={resumo.fechadasMes} Icone={ClipboardCheck} tom="green" />
      </div>

      {erro && <div className="rounded border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">{erro}</div>}

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : vista === 'acoes' ? (
        <VistaAcoes lista={lista} filtro={filtro} setFiltro={setFiltro} hoje={hoje} gestoras={gestoras} responsaveis={responsaveis} locais={locais}
          onAbrir={a => setSelId(a.id)} />
      ) : vista === 'auditorias' ? (
        <VistaAuditorias auditorias={auditorias} acoes={acoes} editavel={editavel} isAdmin={isAdmin}
          onEditar={a => setAudForm({ id: a.id, inicial: formDeAuditoria(a) })}
          onApagar={a => setAApagar({ tipo: 'auditoria', id: a.id, nome: `${tipoAuditoriaLabel(a.tipo)} · ${a.equipa}` })}
          onNovaAcao={a => setForm({ id: null, inicial: acaoFormVazio({ auditoria_id: a.id, local: a.local ?? '', origem: a.tipo === 'retail_standard' ? 'auditoria_marca' : a.tipo === 'pgo' ? 'pgo' : 'auditoria_kaizen', tema: a.tipo === 'retail_standard' ? 'retail_standard' : 'kaizen' }) })}
          onVerAcoes={() => setVista('acoes')} />
      ) : (
        <VistaSupervisao acoes={acoes} hoje={hoje} onAbrir={a => setSelId(a.id)}
          onResponsavel={nome => { setVista('acoes'); setFiltro({ ...FILTRO_INICIAL, responsavel: nome }); }}
          onGestora={nome => { setVista('acoes'); setFiltro({ ...FILTRO_INICIAL, gestora: nome }); }} />
      )}

      <AcaoDetalhe acao={sel} hoje={hoje} editavel={editavel} podeApagar={isAdmin}
        auditoria={auditorias.find(x => x.id === sel?.auditoria_id) ?? null}
        ocorrencia={ocorrencias.find(x => x.id === sel?.ocorrencia_id) ?? null}
        onClose={() => setSelId(null)} onEstado={mudarEstado} onMudou={() => void carregar()}
        onEditar={a => setForm({ id: a.id, inicial: formDeAcao(a) })}
        onApagar={a => setAApagar({ tipo: 'acao', id: a.id, nome: a.titulo })} />

      <AcaoDialog aberto={!!form} titulo={form?.id ? 'Editar ação' : 'Nova ação'} inicial={form?.inicial ?? acaoFormVazio()}
        responsaveis={responsaveis} gestoras={gestoras} locais={locais} auditorias={auditorias} ocorrencias={ocorrencias}
        onClose={() => setForm(null)} onSave={gravarAcao} />

      <AuditoriaDialog aberto={!!audForm} inicial={audForm?.inicial ?? auditoriaFormVazio(hoje)} equipas={equipas} locais={locais}
        onClose={() => setAudForm(null)}
        onSave={async f => { await gravarAuditoria(audForm?.id ?? null, f); toast.success('Auditoria gravada.'); setAudForm(null); await carregar(); }} />

      <AlertDialog open={!!aApagar} onOpenChange={o => { if (!o) setAApagar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar {aApagar?.tipo === 'acao' ? 'a ação' : 'a auditoria'}?</AlertDialogTitle>
            <AlertDialogDescription>
              {aApagar?.nome}. {aApagar?.tipo === 'acao' ? 'O histórico vai junto.' : 'As ações que saíram dela ficam, sem a ligação.'} Não se pode desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmarApagar()}>Apagar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ── KPI ─────────────────────────────────────────────────────────────────────── */

const TONS = {
  red: 'text-red-600 dark:text-red-400',
  amber: 'text-amber-600 dark:text-amber-400',
  green: 'text-green-600 dark:text-green-400',
} as const;

function Kpi({ titulo, valor, Icone, tom, onClick, ativo }: {
  titulo: string; valor: number; Icone: typeof ListChecks; tom?: keyof typeof TONS; onClick?: () => void; ativo?: boolean;
}) {
  const conteudo = (
    <>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight text-muted-foreground sm:text-xs"><Icone className={cn('h-3.5 w-3.5 shrink-0', tom && TONS[tom])} /><span className="min-w-0">{titulo}</span></div>
      <div className={cn('mt-0.5 text-xl font-bold tabular-nums sm:mt-1 sm:text-2xl', tom && valor > 0 && TONS[tom])}>{valor}</div>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={ativo}
      className={cn('rounded-lg border bg-card p-2.5 text-left transition-colors hover:bg-muted/40 sm:p-3', ativo && 'border-primary ring-1 ring-primary')}>{conteudo}</button>
  ) : <div className="rounded-lg border bg-card p-2.5 sm:p-3">{conteudo}</div>;
}

/* ── Vista Ações ─────────────────────────────────────────────────────────────── */

const TODOS = 'all';

function VistaAcoes({ lista, filtro, setFiltro, hoje, gestoras, responsaveis, locais, onAbrir }: {
  lista: Acao[]; filtro: Filtro; setFiltro: (f: Filtro) => void; hoje: string;
  gestoras: string[]; responsaveis: string[]; locais: string[]; onAbrir: (a: Acao) => void;
}) {
  const set = <K extends keyof Filtro>(k: K, v: Filtro[K]) => setFiltro({ ...filtro, [k]: v });
  const filtrado = JSON.stringify(filtro) !== JSON.stringify(FILTRO_INICIAL);
  // No telemóvel os filtros ficam recolhidos atrás de um botão (com o nº de filtros ativos).
  const [verFiltros, setVerFiltros] = useState(false);
  const nFiltros = (Object.keys(FILTRO_INICIAL) as (keyof Filtro)[]).filter(k => k !== 'q' && filtro[k] !== FILTRO_INICIAL[k]).length;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 sm:hidden">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Pesquisar…" value={filtro.q} onChange={e => set('q', e.target.value)} className="h-9 pl-7 text-sm" />
        </div>
        <Button size="sm" variant={nFiltros ? 'default' : 'outline'} className="h-9 shrink-0 gap-1.5" aria-expanded={verFiltros} onClick={() => setVerFiltros(v => !v)}>
          <SlidersHorizontal className="h-4 w-4" />Filtros{nFiltros > 0 && ` (${nFiltros})`}
        </Button>
      </div>
      <div className={cn('grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center', !verFiltros && 'hidden sm:flex')}>
        <div className="relative hidden w-56 sm:block">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Pesquisar…" value={filtro.q} onChange={e => set('q', e.target.value)} className="h-8 pl-7 text-sm" />
        </div>
        <Filtro label="Estado" value={filtro.estado} onChange={v => set('estado', v as Filtro['estado'])}
          opcoes={[{ value: 'ativas', label: 'Ativas' }, { value: TODOS, label: 'Todos os estados' }, ...ESTADOS.map(e => ({ value: e.value, label: e.label }))]} />
        <Filtro label="Tema" value={filtro.tema} onChange={v => set('tema', v as Filtro['tema'])}
          opcoes={[{ value: TODOS, label: 'Todos os temas' }, ...TEMAS.map(t => ({ value: t.value, label: t.label }))]} />
        <Filtro label="Responsável" value={filtro.responsavel} onChange={v => set('responsavel', v)}
          opcoes={[{ value: TODOS, label: 'Todos os responsáveis' }, ...responsaveis.map(r => ({ value: r, label: r }))]} />
        <Filtro label="Gestora" value={filtro.gestora} onChange={v => set('gestora', v)}
          opcoes={[{ value: TODOS, label: 'Todas as gestoras' }, ...gestoras.map(g => ({ value: g, label: g }))]} />
        {locais.length > 1 && (
          <Filtro label="Local" value={filtro.local} onChange={v => set('local', v)}
            opcoes={[{ value: TODOS, label: 'Todos os locais' }, ...locais.map(l => ({ value: l, label: l }))]} />
        )}
        <Filtro label="Foco" value={filtro.foco} onChange={v => set('foco', v as Foco)}
          opcoes={[{ value: 'todas', label: 'Sem foco' }, { value: 'atrasadas', label: 'Atrasadas' }, { value: 'paradas', label: `Paradas +${DIAS_PARADA}d` }, { value: 'evidencia', label: 'Falta evidência' }]} />
        {filtrado && <Button size="sm" variant="ghost" className="h-8 text-xs sm:w-auto" onClick={() => setFiltro(FILTRO_INICIAL)}>Limpar</Button>}
      </div>

      {lista.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Sem ações para mostrar.</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {lista.map(a => <LinhaAcao key={a.id} a={a} hoje={hoje} onAbrir={onAbrir} />)}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">{lista.length} ação(ões). Ordem: atrasadas, paradas, prioridade e prazo.</p>
    </div>
  );
}

function LinhaAcao({ a, hoje, onAbrir }: { a: Acao; hoje: string; onAbrir: (a: Acao) => void }) {
  const atrasada = isAtrasada(a, hoje);
  const parada = isParada(a, hoje);
  return (
    <li>
      <button type="button" onClick={() => onAbrir(a)} className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-muted/40">
        <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', atrasada ? 'bg-red-600' : parada ? 'bg-amber-500' : isAtiva(a) ? 'bg-sky-500' : 'bg-slate-300')} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="line-clamp-2 text-sm font-medium sm:truncate">{a.titulo}</span>
            <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium', estadoDef(a.estado).cls)}>{estadoDef(a.estado).label}</span>
            {a.prioridade !== 'normal' && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium', prioridadeDef(a.prioridade).cls)}>{prioridadeDef(a.prioridade).label}</span>}
            {faltaEvidencia(a) && <FileWarning className="h-3.5 w-3.5 text-violet-600" aria-label="Falta evidência" />}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {[temaLabel(a.tema), a.responsavel ?? 'Sem responsável', a.gestora && `acomp. ${a.gestora}`, a.local].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="shrink-0 text-right text-xs tabular-nums">
          <div className={cn(atrasada && 'font-semibold text-red-600 dark:text-red-400')}>{a.prazo ? fmtDia(a.prazo) : 'Sem prazo'}</div>
          {isAtiva(a) && <div className={cn('text-[11px] text-muted-foreground', parada && 'font-medium text-amber-600 dark:text-amber-400')}>ponto há {diasSemPonto(a, hoje)}d</div>}
        </div>
      </button>
    </li>
  );
}

function Filtro({ label, value, onChange, opcoes }: { label: string; value: string; onChange: (v: string) => void; opcoes: { value: string; label: string }[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-9 w-full min-w-0 text-xs sm:h-8 sm:w-auto sm:min-w-[120px]"><SelectValue /></SelectTrigger>
      <SelectContent>{opcoes.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/* ── Vista Auditorias ────────────────────────────────────────────────────────── */

function VistaAuditorias({ auditorias, acoes, editavel, isAdmin, onEditar, onApagar, onNovaAcao, onVerAcoes }: {
  auditorias: Auditoria[]; acoes: Acao[]; editavel: boolean; isAdmin: boolean;
  onEditar: (a: Auditoria) => void; onApagar: (a: Auditoria) => void; onNovaAcao: (a: Auditoria) => void; onVerAcoes: () => void;
}) {
  const series = useMemo(() => seriesAuditorias(auditorias), [auditorias]);
  if (auditorias.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">Ainda não há auditorias registadas.</p>;
  return (
    <div className="space-y-4">
      {series.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evolução por equipa</h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {series.map(s => {
              const ult = s.pontos[s.pontos.length - 1];
              const ant = s.pontos.length > 1 ? s.pontos[s.pontos.length - 2] : null;
              const delta = ant ? ult.resultado - ant.resultado : null;
              return (
                <div key={s.chave} className="rounded-lg border bg-card p-3">
                  <div className="truncate text-xs font-semibold text-muted-foreground" title={s.chave}>{s.chave}</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums">{ult.resultado.toLocaleString('pt-PT')}%</span>
                    {delta != null && (
                      <span className={cn('text-xs font-semibold tabular-nums', delta >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400')}>
                        {delta >= 0 ? '+' : ''}{delta.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} pp
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex h-8 items-end gap-0.5" aria-label={`Histórico de ${s.chave}`}>
                    {s.pontos.slice(-12).map(p => (
                      <div key={p.data} className="flex-1 rounded-sm bg-primary/70" style={{ height: `${Math.max(4, p.resultado)}%` }} title={`${fmtDia(p.data)}: ${p.resultado}%`} />
                    ))}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">Última: {fmtDia(ult.data)}{ant ? ` · anterior ${ant.resultado}%` : ''}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Registo</h3>
        <ul className="divide-y rounded-lg border bg-card">
          {auditorias.map(a => {
            const ligadas = acoes.filter(x => x.auditoria_id === a.id);
            const abertas = ligadas.filter(isAtiva).length;
            return (
              <li key={a.id} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{tipoAuditoriaLabel(a.tipo)} · {a.equipa}</div>
                    <div className="text-xs text-muted-foreground">{[fmtDia(a.data), a.local, a.maturidade].filter(Boolean).join(' · ')}</div>
                    {a.obs && <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{a.obs}</div>}
                  </div>
                  {a.resultado != null && <span className="shrink-0 text-lg font-bold tabular-nums">{a.resultado.toLocaleString('pt-PT')}%</span>}
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-start">
                <button type="button" className="text-xs text-primary hover:underline" onClick={onVerAcoes}>
                  {ligadas.length} ação(ões){abertas ? `, ${abertas} aberta(s)` : ''}
                </button>
                {editavel && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => onNovaAcao(a)}><Plus className="h-3.5 w-3.5" />Ação</Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Editar auditoria" onClick={() => onEditar(a)}><Pencil className="h-3.5 w-3.5" /></Button>
                    {isAdmin && <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" aria-label="Apagar auditoria" onClick={() => onApagar(a)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                  </div>
                )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/* ── Vista Supervisão ────────────────────────────────────────────────────────── */

function VistaSupervisao({ acoes, hoje, onAbrir, onResponsavel, onGestora }: {
  acoes: Acao[]; hoje: string; onAbrir: (a: Acao) => void; onResponsavel: (n: string) => void; onGestora: (n: string) => void;
}) {
  const resp = useMemo(() => porPessoa(acoes, 'responsavel', hoje), [acoes, hoje]);
  const gest = useMemo(() => porPessoa(acoes, 'gestora', hoje), [acoes, hoje]);
  const temas = useMemo(() => porTema(acoes, hoje), [acoes, hoje]);
  const evidencia = useMemo(() => ordenar(acoes.filter(faltaEvidencia), hoje), [acoes, hoje]);
  const maisParadas = useMemo(() => acoes.filter(a => isParada(a, hoje)).sort((a, b) => diasSemPonto(b, hoje) - diasSemPonto(a, hoje)).slice(0, 8), [acoes, hoje]);

  if (!acoes.some(isAtiva)) return <p className="py-8 text-center text-sm text-muted-foreground">Não há ações ativas.</p>;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
      <TabelaPessoas titulo="Por responsável" linhas={resp} onClick={onResponsavel} />
      <TabelaPessoas titulo="Por gestora" linhas={gest} onClick={onGestora} />

      <section className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Por tema</h3>
        <ul className="divide-y rounded-lg border bg-card">
          {temas.map(t => (
            <li key={t.tema} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{t.label}</span>
              <span className="tabular-nums">{t.ativas}</span>
              <span className={cn('w-20 text-right text-xs tabular-nums', t.atrasadas ? 'font-semibold text-red-600 dark:text-red-400' : 'text-muted-foreground')}>{t.atrasadas} atrasada(s)</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Há mais tempo sem ponto de situação</h3>
        {maisParadas.length === 0 ? <p className="rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">Nenhuma parada há mais de {DIAS_PARADA} dias.</p> : (
          <ul className="divide-y rounded-lg border bg-card">
            {maisParadas.map(a => (
              <li key={a.id}>
                <button type="button" onClick={() => onAbrir(a)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted/40">
                  <span className="min-w-0 flex-1 truncate">{a.titulo}<span className="text-xs text-muted-foreground"> · {a.responsavel ?? 'sem responsável'}</span></span>
                  <span className="text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400">{diasSemPonto(a, hoje)}d</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-1.5 lg:col-span-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">À espera de evidência para a marca</h3>
        {evidencia.length === 0 ? <p className="rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">Nada pendente.</p> : (
          <ul className="divide-y rounded-lg border bg-card">
            {evidencia.map(a => (
              <li key={a.id}>
                <button type="button" onClick={() => onAbrir(a)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted/40">
                  <FileWarning className="h-4 w-4 shrink-0 text-violet-600" />
                  <span className="min-w-0 flex-1 truncate">{a.titulo}<span className="text-xs text-muted-foreground"> · {a.responsavel ?? 'sem responsável'}</span></span>
                  <span className={cn('text-xs tabular-nums', isAtrasada(a, hoje) && 'font-semibold text-red-600 dark:text-red-400')}>{a.prazo ? fmtDia(a.prazo) : 'Sem prazo'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function TabelaPessoas({ titulo, linhas, onClick }: { titulo: string; linhas: ReturnType<typeof porPessoa>; onClick: (n: string) => void }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</h3>
      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full table-fixed text-sm sm:table-auto">
          <thead className="bg-muted/40 text-[11px] text-muted-foreground">
            <tr><th className="px-3 py-1.5 text-left font-medium">Nome</th><th className="w-14 px-2 text-right font-medium sm:w-auto">Ativas</th><th className="w-14 px-2 text-right font-medium sm:w-auto"><span className="sm:hidden" title="Atrasadas">Atras.</span><span className="hidden sm:inline">Atrasadas</span></th><th className="w-14 px-2 text-right font-medium sm:w-auto">Paradas</th><th className="hidden px-3 text-right font-medium sm:table-cell">Mais antiga</th></tr>
          </thead>
          <tbody className="divide-y">
            {linhas.map(l => (
              <tr key={l.nome} className="cursor-pointer hover:bg-muted/40" onClick={() => onClick(l.nome)}>
                <td className="max-w-0 truncate px-3 py-1.5 sm:max-w-[160px]">{l.nome}</td>
                <td className="px-2 text-right tabular-nums">{l.ativas}</td>
                <td className={cn('px-2 text-right tabular-nums', l.atrasadas && 'font-semibold text-red-600 dark:text-red-400')}>{l.atrasadas}</td>
                <td className={cn('px-2 text-right tabular-nums', l.paradas && 'font-semibold text-amber-600 dark:text-amber-400')}>{l.paradas}</td>
                <td className="hidden px-3 text-right tabular-nums text-muted-foreground sm:table-cell">{l.maisAntiga}d</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
