import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { useEotScope } from '@/hooks/useEotScope';
import { TABS } from '@/lib/permissions';
import { fetchAll } from '@/lib/paginar';
import { loadControlVuFromDb } from '@/lib/control-records-vu';
import { listSeguros } from '@/lib/seguros';
import { listEotContracts } from '@/lib/eot';
import {
  candidatosDemos, candidatosEot, candidatosSeguros, candidatosStock, candidatosVn, candidatosVu, pesquisar, MIN_CARACTERES,
  type Candidato, type FonteKey, type RetomaPesq, type ViaturaPesq,
} from '@/lib/pesquisa';

/* ── Pesquisa global (Ctrl/⌘+K) ────────────────────────────────────────────────
 * As fontes carregam-se na 1.ª abertura e só se a pessoa tem acesso ao tab
 * (a RLS continua a ser a barreira real). Enter abre o 1.º resultado.
 * ──────────────────────────────────────────────────────────────────────────── */

type Fontes = Partial<Record<FonteKey, Candidato[]>>;
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

function PesquisaDialogo({ aberto, setAberto }: { aberto: boolean; setAberto: (v: boolean) => void }) {
  const navigate = useNavigate();
  const { data } = useData();
  const { canView, canEdit } = usePermissions();
  const { scope } = useEotScope();
  const { openEditor } = useRecordEditor();
  const [q, setQ] = useState('');
  const [fontes, setFontes] = useState<Fontes>({});
  const [aCarregar, setACarregar] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const carregou = useRef(false);

  const podeVer = useCallback((tabs: string[]) => tabs.some(t => canView(t)), [canView]);

  const carregar = useCallback(async () => {
    setACarregar(true);
    // Cada fonte falha sozinha: uma indisponível não impede as outras.
    const tentar = async <T,>(f: () => Promise<T[]>): Promise<T[]> => { try { return await f(); } catch { return []; } };
    const [vu, demos, stock, seguros, eot] = await Promise.all([
      podeVer(['wip', 'funil-vu']) ? tentar(loadControlVuFromDb) : Promise.resolve([]),
      canView('demos') ? tentar(() => fetchAll<ViaturaPesq>((f, t) =>
        supabase.from('viaturas').select('chassis, matricula, marca, modelo, versao, encomenda').order('chassis').range(f, t) as unknown as Page<ViaturaPesq>)) : Promise.resolve([]),
      canView('stock') ? tentar(() => fetchAll<RetomaPesq>((f, t) =>
        supabase.from('retomas').select('id, marca, modelo, matricula, arquivada').order('id').range(f, t) as unknown as Page<RetomaPesq>)) : Promise.resolve([]),
      canView('seguros') ? tentar(listSeguros) : Promise.resolve([]),
      canView('end-of-term') ? tentar(() => listEotContracts(scope)) : Promise.resolve([]),
    ]);
    setFontes({
      vu: candidatosVu(vu), demos: candidatosDemos(demos), stock: candidatosStock(stock),
      seguros: candidatosSeguros(seguros), eot: candidatosEot(eot),
    });
    setACarregar(false);
  }, [canView, podeVer, scope]);

  useEffect(() => {
    if (aberto && !carregou.current) { carregou.current = true; void carregar(); }
    if (!aberto) { setQ(''); setAtivo(0); }
  }, [aberto, carregar]);

  const candidatos = useMemo<Candidato[]>(() => {
    const vn = podeVer(['carteira', 'retails', 'producao']) ? candidatosVn(data?.control ?? []) : [];
    return [...vn, ...Object.values(fontes).flat()];
  }, [data, fontes, podeVer]);

  const grupos = useMemo(() => pesquisar(q, candidatos), [q, candidatos]);
  const lista = useMemo(() => grupos.flatMap(g => g.itens), [grupos]);

  const abrir = (c: Candidato) => {
    setAberto(false);
    if (c.fonte === 'vn' && c.recordId && (canEdit('dados') || canEdit('database'))) {
      openEditor(c.recordId);
      return;
    }
    const tab = c.tabs.find(t => canView(t));
    const path = TABS.find(t => t.key === tab)?.path;
    if (path) navigate(path);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo(i => Math.min(i + 1, lista.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && lista[ativo]) { e.preventDefault(); abrir(lista[ativo]); }
  };

  return (
    <>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">Pesquisa global</DialogTitle>
          <DialogDescription className="sr-only">Procura por matrícula, chassis, encomenda, Bizagi, contrato ou nome.</DialogDescription>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input autoFocus value={q} onChange={e => { setQ(e.target.value); setAtivo(0); }} onKeyDown={onKeyDown}
              placeholder="Matrícula, chassis, encomenda, Bizagi, contrato, cliente…"
              className="h-11 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            {aCarregar && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          <div className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
            {q.replace(/\s/g, '').length < MIN_CARACTERES ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">Escreve pelo menos {MIN_CARACTERES} caracteres. Só procura onde tens acesso.</p>
            ) : grupos.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">{aCarregar ? 'A procurar…' : 'Sem resultados.'}</p>
            ) : grupos.map(g => (
              <div key={g.fonte} className="mb-2">
                <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {g.titulo}{g.total > g.itens.length ? ` · ${g.itens.length} de ${g.total}` : ''}
                </p>
                {g.itens.map(c => {
                  const i = lista.indexOf(c);
                  return (
                    <button key={c.id} type="button" role="option" aria-selected={i === ativo}
                      onMouseEnter={() => setAtivo(i)} onClick={() => abrir(c)}
                      className={`flex w-full flex-col rounded px-2 py-1.5 text-left ${i === ativo ? 'bg-muted' : ''}`}>
                      <span className="truncate text-sm font-medium text-foreground">{c.titulo}</span>
                      <span className="truncate text-[11px] text-muted-foreground">{c.detalhe}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* O botão e o atalho vivem aqui; o resto (contextos, carregamento) só monta na 1.ª abertura,
 * para a barra de topo não pagar o custo de uma pesquisa que talvez nunca se use. */
export function PesquisaGlobal() {
  const [aberto, setAberto] = useState(false);
  const [jaAbriu, setJaAbriu] = useState(false);
  const abrir = (v: boolean) => { setAberto(v); if (v) setJaAbriu(true); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAberto(a => !a); setJaAbriu(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <button type="button" onClick={() => abrir(true)} aria-label="Pesquisar (Ctrl+K)" title="Pesquisar (Ctrl+K)"
        className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Pesquisar</span>
        <kbd className="hidden md:inline rounded bg-muted px-1 text-[10px] font-mono">Ctrl K</kbd>
      </button>
      {jaAbriu && <PesquisaDialogo aberto={aberto} setAberto={abrir} />}
    </>
  );
}
