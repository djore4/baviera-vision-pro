import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { useAuth } from '@/App';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { meuResp, nomeCurto, PRAZOS } from '@/lib/painel';
import { linhasSemBizagi, ordenarBizagi, porResponsavel, type ColunaBizagi, type DirOrdem, type UrgenciaBizagi } from '@/lib/bizagi';
import { formatDate } from '@/lib/viaturas';
import { chip } from '@/lib/chip';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { GraficoBizagi } from '@/components/kaizen/GraficoBizagi';

/* ── Kaizen · Bizagi (Vendas VN) ──────────────────────────────────────────────
 * Negócios com data de fecho e ainda sem número de processo Bizagi. Quem é comercial vê, por
 * omissão, os seus; o administrador abre em todos, sem barra de filtros. Para todos, o gráfico
 * filtra por clique: a barra por responsável, a legenda por antiguidade (combinam-se). As colunas
 * da tabela ordenam-se clicando no cabeçalho. Só consulta: o número Bizagi regista-se no aviso do
 * Diário ou no registo do negócio. Regras em lib/bizagi.
 * ──────────────────────────────────────────────────────────────────────────── */

const COLUNAS: { key: ColunaBizagi; label: string }[] = [
  { key: 'resp', label: 'Resp.' }, { key: 'cliente', label: 'Cliente' }, { key: 'viatura', label: 'Viatura' },
  { key: 'enc', label: 'ENC' }, { key: 'estado', label: 'Estado' }, { key: 'neg', label: 'Data fecho' },
  { key: 'dias', label: 'Sem Bizagi há' },
];

const URG: Record<UrgenciaBizagi, { label: string; cls: string }> = {
  atrasado: { label: `${PRAZOS.bizagiDias * 2}+ dias`, cls: 'bg-red-500/15 text-red-600' },
  aviso: { label: `${PRAZOS.bizagiDias}+ dias`, cls: 'bg-amber-500/15 text-amber-600' },
  recente: { label: 'Recente', cls: 'bg-muted text-muted-foreground' },
};

export default function BizagiPage() {
  const { data } = useData();
  const { session } = useAuth();
  const { me, effectiveEmail, isAdmin } = usePermissions();
  const [q, setQ] = useState('');
  // undefined = por omissão (o próprio, se for comercial); null = todos.
  const [respSel, setRespSel] = useState<string | null | undefined>(undefined);
  const [urg, setUrg] = useState<UrgenciaBizagi | null>(null);
  // Por omissão: o fecho mais antigo primeiro (a ordem de linhasSemBizagi).
  const [ordem, setOrdem] = useState<{ col: ColunaBizagi; dir: DirOrdem }>({ col: 'dias', dir: 'desc' });
  const hoje = useMemo(() => new Date(), []);

  const linhas = useMemo(() => linhasSemBizagi(data?.control ?? [], hoje), [data, hoje]);
  const contagem = useMemo(() => porResponsavel(linhas), [linhas]);
  const email = effectiveEmail ?? session?.user.email ?? null;
  const eu = useMemo(
    () => meuResp(nomeCurto(me?.nome, email) || email, (data?.control ?? []).map(r => r.resp)),
    [me, email, data],
  );
  // O administrador abre em todos; o comercial abre nos seus.
  const resp = respSel === undefined ? (isAdmin ? null : eu) : respSel;

  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase();
    const f = linhas
      .filter(l => !resp || (l.r.resp.trim() || '—') === resp)
      .filter(l => !urg || l.urgencia === urg)
      .filter(l => !t || `${l.r.cliente} ${l.r.enc} ${l.r.chas} ${l.r.model} ${l.r.version} ${l.r.resp}`.toLowerCase().includes(t));
    return ordenarBizagi(f, ordem.col, ordem.dir);
  }, [linhas, resp, urg, q, ordem]);

  const ordenar = (col: ColunaBizagi) => setOrdem(o => o.col === col
    ? { col, dir: o.dir === 'asc' ? 'desc' : 'asc' }
    // Datas/antiguidade começam pelo mais antigo; texto de A a Z.
    : { col, dir: col === 'dias' ? 'desc' : 'asc' });

  if (!data) return <div className="grid h-96 place-items-center text-sm text-muted-foreground">A carregar os negócios…</div>;

  const doEscopo = resp ? linhas.filter(l => (l.r.resp.trim() || '—') === resp) : linhas;
  const tile = (label: string, n: number, cls = '') => (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-2xl font-black tabular-nums', cls)}>{n}</p>
    </div>
  );

  return (
    <div className="space-y-4 p-4 lg:p-6">
      <div className="grid grid-cols-3 gap-2">
        {tile('Sem Bizagi', doEscopo.length)}
        {tile(`Há ${PRAZOS.bizagiDias}+ dias`, doEscopo.filter(l => l.urgencia !== 'recente').length, 'text-amber-600')}
        {tile(`Há ${PRAZOS.bizagiDias * 2}+ dias`, doEscopo.filter(l => l.urgencia === 'atrasado').length, 'text-red-600')}
      </div>

      <GraficoBizagi dados={contagem} selecionado={resp} urgencia={urg} eu={eu} onSelect={setRespSel} onUrgencia={setUrg} />

      {!isAdmin && <div className="flex flex-wrap items-center gap-2">
        <div className="mr-2 flex flex-wrap items-center gap-1" role="group" aria-label="Responsável">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Responsável</span>
          <button className={chip(!resp)} onClick={() => setRespSel(null)}>Todos ({linhas.length})</button>
          {eu && <button className={chip(resp === eu)} onClick={() => setRespSel(eu)}>Os meus ({contagem.find(c => c.resp === eu)?.n ?? 0})</button>}
          {resp && resp !== eu && <button className={chip(true)} onClick={() => setRespSel(null)}>{resp} ✕</button>}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Cliente, ENC, chassis, modelo…" className="h-9 pl-8 text-xs" />
        </div>
      </div>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[760px] text-xs">
          <thead>
            <tr className="border-b text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              {COLUNAS.map(c => {
                const ativa = ordem.col === c.key;
                const Icone = !ativa ? ArrowUpDown : ordem.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th key={c.key} className="p-0" aria-sort={ativa ? (ordem.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => ordenar(c.key)}
                      className={cn('inline-flex w-full items-center gap-1 p-2.5 uppercase tracking-widest transition-colors hover:text-foreground', ativa && 'text-foreground')}>
                      {c.label}
                      <Icone className={cn('h-3 w-3 shrink-0', ativa ? 'text-primary' : 'opacity-40')} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visiveis.map(({ r, dias, urgencia }) => (
              <tr key={r.id ?? `${r.enc}-${r.chas}`} className="border-b last:border-0">
                <td className="p-2.5 font-bold">{r.resp || '—'}</td>
                <td className="p-2.5">{r.cliente || '—'}</td>
                <td className="p-2.5">{[r.model, r.version].filter(Boolean).join(' ') || '—'}
                  {r.chas.trim() && <span className="ml-1 text-muted-foreground">…{r.chas.trim().slice(-7)}</span>}</td>
                <td className="p-2.5 tabular-nums">{r.enc.trim() || '—'}</td>
                <td className="p-2.5">{r.status || '—'}</td>
                <td className="p-2.5 tabular-nums">{formatDate(r.neg)}</td>
                <td className="p-2.5">
                  <span className="tabular-nums">{dias === 0 ? 'hoje' : `${dias} dia${dias === 1 ? '' : 's'}`}</span>
                  {urgencia !== 'recente' && (
                    <span className={cn('ml-2 rounded-md px-2 py-0.5 text-[10px] font-bold', URG[urgencia].cls)}>{URG[urgencia].label}</span>
                  )}
                </td>
              </tr>
            ))}
            {visiveis.length === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">
                {linhas.length === 0 ? 'Todos os negócios fechados têm Bizagi.' : 'Sem negócios neste filtro.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
