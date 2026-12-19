import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { comQoR } from '@/lib/texto';
import { toast } from 'sonner';
import { useIsMobile } from '@/hooks/use-mobile';
import { fireConfetti } from '@/lib/confetti';
import { useData } from '@/contexts/DataContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { usePermissions } from '@/contexts/PermissionsContext';
import { PeriodFilter } from '@/components/PeriodFilter';
import { FiltrosToggle } from '@/components/FiltrosToggle';
import { ExtraFilters, ExtraFilterChips, isParked, type ExtraFiltersState, type Garantia } from '@/components/ExtraFilters';
import { formatDate } from '@/lib/viaturas';
import { toLocalIsoDay } from '@/lib/utils';
import { RowDeleteButton } from '@/components/RowDeleteButton';
import { ArrowUpDown, ArrowUp, ArrowDown, Search, Download, Plus, Trophy } from 'lucide-react';
import { BarraMeses } from '@/components/negocio/BarraMeses';
import { usePeriodoNegocio } from '@/lib/periodo-meses';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ImportarButton from '@/components/ImportarButton';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LabelList, Legend,
} from 'recharts';

const COLORS = ['#1C69D4', '#16A34A', '#DC2626', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#6366F1'];
const FIN_COLORS: Record<string, string> = { PP: '#1C69D4', FS: '#16A34A', Fext: '#F59E0B', Fint: '#8B5CF6' };

type SortKey = 'neg' | 'mes1' | 'resp' | 'type' | 'model' | 'version' | 'cliente' | 'fin' | 'biz' | 'enc' | 'chas' | 'mat' | 'dmat' | 'date298' | 'dfat';
type SortDir = 'asc' | 'desc';

/** `emNegocio`: sub-tab Produção do Negócio VN. O período vem da barra de meses (partilhada com as
 *  Entregas) em vez do filtro global, os outros filtros ficam num botão ao lado, o "Novo negócio"
 *  sobe para o topo e sai o gráfico do método de pagamento. */
export default function ProducaoPage({ emNegocio = false }: { emNegocio?: boolean }) {
  const { data, filter: filtroGlobal } = useData();
  const agora = new Date();
  const [faixa, setFaixa] = usePeriodoNegocio(agora);
  const filter = useMemo(() => (emNegocio
    ? { years: [faixa.ano], quarters: [], months: Array.from({ length: faixa.ate - faixa.de + 1 }, (_, i) => faixa.ano * 100 + faixa.de + i) }
    : filtroGlobal), [emNegocio, faixa.ano, faixa.de, faixa.ate, filtroGlobal]);
  const anoMin = useMemo(() => {
    const anos = (data?.control ?? []).map(r => r.neg?.getFullYear()).filter((y): y is number => !!y);
    return anos.length ? Math.min(...anos) : agora.getFullYear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const { openEditor, openNew, deleteRecord } = useRecordEditor();
  // Espelha a política RLS de control_records: escreve quem edita Dados ou Database.
  const { canEdit } = usePermissions();
  const canEditRecords = canEdit('dados') || canEdit('database');
  // Negócio novo entra já fechado (Carteira) e datado de hoje, para aparecer aqui e seguir o fluxo.
  const novoNegocio = () => {
    const h = new Date();
    openNew({ status: 'Carteira', type: 'VN', neg: toLocalIsoDay(new Date(h.getFullYear(), h.getMonth(), h.getDate())) });
  };
  const isMobile = useIsMobile();
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [selectedResp, setSelectedResp] = useState<string | null>(null);
  const [selectedFin, setSelectedFin] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [selectedQor, setSelectedQor] = useState<boolean | null>(null);
  const [selectedBev, setSelectedBev] = useState<boolean | null>(null);
  const [selectedM, setSelectedM] = useState<boolean | null>(null);
  const [selectedRet, setSelectedRet] = useState<boolean | null>(null);
  const [selectedGar, setSelectedGar] = useState<Garantia>(null);
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(new Set());
  const [selectedPark, setSelectedPark] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('neg');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [searchTerm, setSearchTerm] = useState('');

  const baseRecords = useMemo(() => {
    if (!data) return [];
    return data.control.filter(r => {
      if (!r.neg) return false;
      const y = r.neg.getFullYear();
      const m = r.neg.getMonth() + 1;
      if (filter.months.length > 0) return filter.months.some(fm => Math.floor(fm / 100) === y && fm % 100 === m);
      if (filter.years.length > 0) return filter.years.includes(y);
      return true;
    });
  }, [data, filter]);

  // Tudo menos o filtro de responsável: o gráfico por responsável mantém todas as
  // barras e esbate as não selecionadas.
  // Os filtros dos gráficos (menos o período e o responsável), para reaplicar a outros universos.
  const aplicarFiltros = useCallback((lista: typeof baseRecords) => {
    let result = lista;
    if (selectedFin) result = result.filter(r => selectedFin === 'N/A' ? !r.fin : r.fin === selectedFin);
    if (selectedModel) result = result.filter(r => r.model === selectedModel);
    if (selectedQor !== null) result = result.filter(r => (r.qor === 1) === selectedQor);
    if (selectedBev !== null) result = result.filter(r => (r.bev === 1) === selectedBev);
    if (selectedM !== null) result = result.filter(r => (r.mPerf === 1) === selectedM);
    if (selectedRet !== null) result = result.filter(r => (r.ret === 1) === selectedRet);
    if (selectedGar) result = result.filter(r => r.gar === selectedGar);
    if (selectedTypes.size > 0) result = result.filter(r => selectedTypes.has(r.type));
    if (selectedPark) result = result.filter(isParked);
    return result;
  }, [selectedFin, selectedModel, selectedQor, selectedBev, selectedM, selectedRet, selectedGar, selectedTypes, selectedPark]);
  const filteredSemResp = useMemo(() => aplicarFiltros(baseRecords), [aplicarFiltros, baseRecords]);

  // Rankings (Negócio VN): negócios fechados por vendedor no trimestre e no ano em curso, até hoje,
  // independentes da barra de meses mas com os outros filtros da página.
  const rankings = useMemo(() => {
    if (!emNegocio || !data) return null;
    const hoje = new Date();
    const ano = hoje.getFullYear();
    const tri = Math.floor(hoje.getMonth() / 3);
    const doAno = aplicarFiltros(data.control.filter(r => r.neg && r.neg.getFullYear() === ano && r.neg <= hoje));
    const contar = (lista: typeof doAno) => {
      const m: Record<string, number> = {};
      lista.forEach(r => { const k = r.resp || '—'; m[k] = (m[k] || 0) + 1; });
      return Object.entries(m).map(([resp, n]) => ({ resp, n })).sort((a, b) => b.n - a.n || a.resp.localeCompare(b.resp));
    };
    return {
      trimestre: { titulo: `Acumulado do trimestre (T${tri + 1} ${ano})`, linhas: contar(doAno.filter(r => Math.floor(r.neg!.getMonth() / 3) === tri)) },
      ano: { titulo: `Acumulado do ano (${ano})`, linhas: contar(doAno) },
    };
  }, [emNegocio, data, aplicarFiltros]);

  const filtered = useMemo(
    () => selectedResp ? filteredSemResp.filter(r => r.resp === selectedResp) : filteredSemResp,
    [filteredSemResp, selectedResp],
  );
  const respDimmed = (resp: string) => !!selectedResp && selectedResp !== resp;

  const extra: ExtraFiltersState = {
    ret: selectedRet, setRet: setSelectedRet, gar: selectedGar, setGar: setSelectedGar,
    types: selectedTypes, setTypes: setSelectedTypes, bev: selectedBev, setBev: setSelectedBev,
    qor: selectedQor, setQor: setSelectedQor, m: selectedM, setM: setSelectedM, park: selectedPark, setPark: setSelectedPark,
  };
  const parkCount = useMemo(() => filtered.filter(isParked).length, [filtered]);

  const negByResp = useMemo(() => {
    if (!data) return [];
    const map: Record<string, number> = {};
    filteredSemResp.forEach(r => { map[r.resp] = (map[r.resp] || 0) + 1; });
    const targetMap: Record<string, number> = {};
    data.objetivosResp.forEach(o => {
      const [oy, om] = o.mes.split('/').map(Number);
      if (!oy || !om) return;
      if (filter.months.length > 0) {
        if (!filter.months.some(fm => Math.floor(fm / 100) === oy && fm % 100 === om)) return;
      } else if (filter.years.length > 0) {
        if (!filter.years.includes(oy)) return;
      }
      targetMap[o.resp] = (targetMap[o.resp] || 0) + o.objetivo;
    });
    const allResps = new Set([...Object.keys(map), ...Object.keys(targetMap)]);
    return Array.from(allResps).map(resp => ({
      resp, total: map[resp] || 0, objetivo: targetMap[resp] || 0,
    })).sort((a, b) => b.total - a.total);
  }, [filteredSemResp, data, filter]);

  const totalNeg = useMemo(
    () => negByResp.reduce((s, r) => s + (selectedResp && selectedResp !== r.resp ? 0 : r.total), 0),
    [negByResp, selectedResp],
  );

  const selectedMonthKeys = useMemo(() => {
    const keys = new Set<string>();
    if (filter.months.length > 0) filter.months.forEach(fm => keys.add(`${Math.floor(fm / 100)}/${String(fm % 100).padStart(2, '0')}`));
    else if (filter.years.length > 0) filter.years.forEach(y => { for (let m = 1; m <= 12; m++) keys.add(`${y}/${String(m).padStart(2, '0')}`); });
    return keys;
  }, [filter]);

  const realization = useMemo(() => {
    if (!data) return { actual: 0, targetCaetano: 0, targetBMW: 0, target110: 0, pct: 0 };
    const matchingObj = data.objetivosTotal.filter(o => {
      if (selectedMonthKeys.size === 0) return true;
      if (selectedMonthKeys.has(o.mes)) return true;
      const normalized = normalizeMonthKey(o.mes);
      return normalized ? selectedMonthKeys.has(normalized) : false;
    });
    const targetCaetano = matchingObj.reduce((s, o) => s + o.orcado, 0);
    const targetBMW = matchingObj.reduce((s, o) => s + o.range2, 0);
    const target110 = matchingObj.reduce((s, o) => s + o.range3, 0);
    const totalObjetivoResp = (() => {
      const tMap: Record<string, number> = {};
      data.objetivosResp.forEach(o => {
        const [oy, om] = o.mes.split('/').map(Number);
        if (!oy || !om) return;
        if (filter.months.length > 0) {
          if (!filter.months.some(fm => Math.floor(fm / 100) === oy && fm % 100 === om)) return;
        } else if (filter.years.length > 0) {
          if (!filter.years.includes(oy)) return;
        }
        tMap[o.resp] = (tMap[o.resp] || 0) + o.objetivo;
      });
      return Object.values(tMap).reduce((s, v) => s + v, 0);
    })();
    const target = totalObjetivoResp || targetBMW;
    const pct = target ? Math.round((totalNeg / target) * 100) : 0;
    return { actual: totalNeg, targetCaetano, targetBMW: totalObjetivoResp || targetBMW, target110, pct };
  }, [data, totalNeg, selectedMonthKeys, filter]);

  // Easter egg: confete ao atingir 100%+ do objetivo (uma vez por sessão).
  const celebrated = useRef(false);
  useEffect(() => {
    if (realization.pct < 100 || realization.targetBMW <= 0) return;
    if (celebrated.current) return;
    celebrated.current = true;
    if (sessionStorage.getItem('egg_goal') === '1') return;
    sessionStorage.setItem('egg_goal', '1');
    fireConfetti();
    toast('🏆 Objetivo atingido!', { description: 'Boa equipa — 100%+ do objetivo.' });
  }, [realization.pct, realization.targetBMW]);

  const finData = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.forEach(r => { if (r.fin) map[r.fin] = (map[r.fin] || 0) + 1; });
    const totalWithFin = Object.values(map).reduce((s, v) => s + v, 0);
    const diff = filtered.length - totalWithFin;
    const entries = Object.entries(map).map(([name, value]) => ({ name, value, pct: Math.round((value / (filtered.length || 1)) * 100) })).sort((a, b) => b.value - a.value);
    if (diff > 0) entries.push({ name: 'N/A', value: diff, pct: Math.round((diff / (filtered.length || 1)) * 100) });
    return entries;
  }, [filtered]);

  const modelData = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.forEach(r => { if (r.model) map[r.model] = (map[r.model] || 0) + 1; });
    const total = filtered.length || 1;
    return Object.entries(map).map(([name, value]) => ({ name, value, pct: Math.round((value / total) * 100) })).sort((a, b) => b.value - a.value);
  }, [filtered]);

  const qorCount = useMemo(() => filtered.filter(r => r.qor === 1).length, [filtered]);
  const bevCount = useMemo(() => filtered.filter(r => r.bev === 1).length, [filtered]);
  const mCount = useMemo(() => filtered.filter(r => r.mPerf === 1).length, [filtered]);

  const tableData = useMemo(() => {
    let rows = [...filtered];
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      rows = rows.filter(r =>
        r.resp?.toLowerCase().includes(term) || r.type?.toLowerCase().includes(term) ||
        r.model?.toLowerCase().includes(term) || r.cliente?.toLowerCase().includes(term) ||
        r.fin?.toLowerCase().includes(term) || r.biz?.toLowerCase().includes(term) ||
        r.enc?.toLowerCase().includes(term) || r.chas?.toLowerCase().includes(term) || r.mat?.toLowerCase().includes(term)
      );
    }
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'neg': cmp = (a.neg?.getTime() || 0) - (b.neg?.getTime() || 0); break;
        case 'dmat': cmp = (a.dmat?.getTime() || 0) - (b.dmat?.getTime() || 0); break;
        case 'date298': cmp = (a.date298?.getTime() || 0) - (b.date298?.getTime() || 0); break;
        case 'dfat': cmp = (a.dfat?.getTime() || 0) - (b.dfat?.getTime() || 0); break;
        default: cmp = ((a as any)[sortKey] || '').localeCompare((b as any)[sortKey] || '');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [filtered, sortKey, sortDir, searchTerm]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="h-3 w-3 ml-0.5 opacity-40" />;
    return sortDir === 'asc' ? <ArrowUp className="h-3 w-3 ml-0.5 text-primary" /> : <ArrowDown className="h-3 w-3 ml-0.5 text-primary" />;
  };

  const toggle = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, val: T, nullVal: T) => {
    setter(prev => prev === val ? nullVal : val);
  };

  const handleRespClick = useCallback((resp: string) => { toggle(setSelectedResp, resp, null as string | null); }, []);
  const handleFinClick = useCallback((fin: string) => { toggle(setSelectedFin, fin, null as string | null); }, []);
  const handleModelClick = useCallback((name: string) => { toggle(setSelectedModel, name, null as string | null); }, []);
  const handleQorClick = useCallback(() => { setSelectedQor(prev => prev === true ? null : true); }, []);
  const handleBevClick = useCallback(() => { setSelectedBev(prev => prev === true ? null : true); }, []);
  const handleMClick = useCallback(() => { setSelectedM(prev => prev === true ? null : true); }, []);

  const exportCSV = useCallback(() => {
    const headers = ['RESP', 'TIPO', 'MODELO', 'VERSÃO', 'CLIENTE', 'FIN', 'Bizagi', 'Encomenda', 'Chassis', 'Matrícula', 'Data Negócio', 'Data Matrícula', 'Data Retail', 'Data Fatura'];
    const rows = tableData.map(r => [r.resp, r.type, r.model, r.version, r.cliente, r.fin, r.biz, r.enc, r.chas, r.mat, formatDate(r.neg), formatDate(r.dmat), formatDate(r.date298), formatDate(r.dfat)]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `producao_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [tableData]);

  const tableColumns: [SortKey, string][] = [
    ['resp', 'RESP'], ['type', 'TIPO'], ['model', 'Modelo'], ['version', 'Versão'],
    ['cliente', 'CLIENTE'], ['fin', 'FIN'], ['biz', 'Bizagi'], ['enc', 'Encomenda'],
    ['chas', 'Chassis'], ['mat', 'Matrícula'], ['neg', 'Data Negócio'],
    ['dmat', 'Data Matrícula'], ['date298', 'Data Retail'], ['dfat', 'Data Fatura'],
  ];

  const activeFilters = [
    selectedResp && `Resp: ${selectedResp}`,
    selectedFin && `Fin: ${selectedFin}`,
    selectedModel && `Modelo: ${selectedModel}`,
    selectedQor !== null && 'QoR: Sim',
    selectedBev !== null && 'BEV: Sim',
    selectedM !== null && 'M: Sim',
    selectedRet !== null && `Retoma: ${selectedRet ? 'Com' : 'Sem'}`,
    selectedGar && `Garantia: ${selectedGar}`,
    selectedTypes.size > 0 && `Tipo: ${Array.from(selectedTypes).join(', ')}`,
    selectedPark && 'Parque',
  ].filter(Boolean) as string[];

  const clearFilter = (type: string) => {
    if (type === 'resp') setSelectedResp(null);
    if (type === 'fin') setSelectedFin(null);
    if (type === 'model') setSelectedModel(null);
    if (type === 'qor') setSelectedQor(null);
    if (type === 'bev') setSelectedBev(null);
    if (type === 'm') setSelectedM(null);
    if (type === 'ret') setSelectedRet(null);
  };

  const HorizontalBarList = ({ data: items, colorMap, selected, onClick }: {
    data: { name: string; value: number; pct: number }[];
    colorMap?: Record<string, string>; selected: string | null; onClick: (name: string) => void;
  }) => {
    const maxVal = items[0]?.value || 1;
    return (
      <div className="space-y-1">
        {items.map((entry, i) => {
          const isDimmed = selected && selected !== entry.name;
          const color = colorMap?.[entry.name] || COLORS[i % COLORS.length];
          return (
            <div key={entry.name} className="flex items-center gap-2 cursor-pointer" onClick={() => onClick(entry.name)} style={{ opacity: isDimmed ? 0.3 : 1 }}>
              <span className="w-2 h-2 rounded-sm flex-shrink-0" style={{ backgroundColor: color }} />
              <span className="text-[10px] w-16 truncate flex-shrink-0">{entry.name}</span>
              <div className="flex-1 h-3 bg-muted rounded-sm overflow-hidden min-w-0">
                <div className="h-full rounded-sm" style={{ width: `${(entry.value / maxVal) * 100}%`, backgroundColor: color }} />
              </div>
              <span className="text-[10px] font-semibold w-6 text-right flex-shrink-0">{entry.value}</span>
              <span className="text-[9px] text-muted-foreground w-8 text-right flex-shrink-0">{entry.pct}%</span>
            </div>
          );
        })}
      </div>
    );
  };

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-muted-foreground">
        <p className="text-lg font-medium">Sem dados carregados</p>
        <p className="text-sm mt-1">Aceda a <strong>Dados</strong> no menu lateral para importar o ficheiro Excel.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-fade-in">
      {emNegocio ? (
        <>
          <BarraMeses valor={faixa} onChange={setFaixa} hoje={agora} anoMin={anoMin} acoes={
            <>
              {canEditRecords && (
                <Button size="sm" className="h-9 gap-1.5 px-4 font-semibold shadow-sm" onClick={novoNegocio}>
                  <Plus className="h-4 w-4" />Novo negócio
                </Button>
              )}
            </>
          } />
          {activeFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground font-medium">Filtros ativos:</span>
              {selectedResp && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('resp')}>{selectedResp} x</Badge>}
              {selectedModel && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('model')}>{selectedModel} x</Badge>}
              <ExtraFilterChips s={extra} className="text-[10px] cursor-pointer" />
            </div>
          )}
        </>
      ) : (
        <FiltrosToggle open={filtrosAbertos} onToggle={() => setFiltrosAbertos(o => !o)} count={activeFilters.length} />
      )}
      <div className="flex flex-col lg:flex-row gap-3">

        {/* Left column (filtros escondidos por omissão) */}
        {!emNegocio && filtrosAbertos && <div className="w-full lg:w-44 flex-shrink-0 space-y-2">
          <PeriodFilter>
            <div className="border-t border-border pt-3">
              <ExtraFilters s={extra} parkCount={parkCount} />
            </div>
          </PeriodFilter>
          {activeFilters.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground font-medium">Filtros ativos:</span>
              {selectedResp && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('resp')}>{selectedResp} x</Badge>}
              {selectedFin && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('fin')}>{selectedFin} x</Badge>}
              {selectedModel && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('model')}>{selectedModel} x</Badge>}
              <ExtraFilterChips s={extra} />
            </div>
          )}
        </div>}

        {/* Main content */}
        <div className="flex-1 min-w-0 space-y-2">

          {/* Row 1 */}
          <div className="grid grid-cols-1 xl:grid-cols-8 gap-2">
            {/* Negócios por Responsável */}
            <div className="order-2 xl:order-1 xl:col-span-5 bg-card border border-border rounded-lg p-2">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Negócios por Responsável</h3>
                <span className="text-sm font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">{totalNeg}</span>
              </div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={negByResp} barSize={40}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="resp" tick={({ x, y, payload }: { x: number; y: number; payload: { value: string } }) => (
                    <text x={x} y={y + 12} textAnchor="middle" fontSize={10} cursor="pointer" fill="hsl(var(--foreground))"
                      opacity={respDimmed(payload.value) ? 0.35 : 1} fontWeight={selectedResp === payload.value ? 'bold' : 'normal'}
                      onClick={() => handleRespClick(payload.value)}>{payload.value}</text>
                  )} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip cursor={false} contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="total" name="Negócios Fechados" fill="#1C69D4" cursor="pointer" onClick={(entry: any) => entry?.resp &&  handleRespClick(entry.resp)}>
                    {negByResp.map(d => <Cell key={d.resp} fill="#1C69D4" opacity={respDimmed(d.resp) ? 0.2 : 1} />)}
                    <LabelList dataKey="total" position="top" fontSize={9} fontWeight="bold" fill="hsl(var(--foreground))" />
                  </Bar>
                  <Bar dataKey="objetivo" name="Objetivo" fill="#334155" cursor="pointer" onClick={(entry: any) => entry?.resp && handleRespClick(entry.resp)}>
                    {negByResp.map(d => <Cell key={d.resp} fill="#334155" opacity={respDimmed(d.resp) ? 0.2 : 1} />)}
                    <LabelList dataKey="objetivo" position="top" fontSize={9} fontWeight="bold" fill="hsl(var(--foreground))" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Realização vs Objetivo */}
            <div className="order-1 xl:order-2 xl:col-span-3">
              <div className="bg-gradient-to-br from-primary/5 to-primary/15 border-2 border-primary/30 rounded-lg p-2 xl:p-3 h-full flex flex-col">
                <p className="text-xs font-bold text-primary uppercase mb-1 xl:mb-2 tracking-wide">Realização vs Objetivo</p>
                {isMobile ? (
                  /* Versão condensada (mobile): barra + percentagem lado a lado */
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <ResponsiveContainer width="100%" height={70}>
                        <BarChart data={[{ name: 'Total', fechados: realization.actual, objetivo: realization.targetBMW }]} barSize={22} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
                          <XAxis type="number" tick={{ fontSize: 9 }} hide />
                          <YAxis type="category" dataKey="name" hide />
                          <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                          <Bar dataKey="fechados" name="Fechados" fill="#1C69D4">
                            <LabelList dataKey="fechados" position="insideRight" fontSize={10} fontWeight="bold" fill="white" />
                          </Bar>
                          <Bar dataKey="objetivo" name="Objetivo" fill="#334155">
                            <LabelList dataKey="objetivo" position="insideRight" fontSize={10} fontWeight="bold" fill="white" />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="text-center flex-shrink-0">
                      <p className="text-xl font-extrabold leading-none" style={{ color: realization.pct >= 100 ? '#16A34A' : realization.pct >= 80 ? '#F59E0B' : '#DC2626' }}>
                        {realization.pct}%
                      </p>
                      <p className="text-[9px] text-muted-foreground mt-0.5">{realization.actual}/{realization.targetBMW}</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex-1">
                      <ResponsiveContainer width="100%" height={130}>
                        <BarChart data={[{ name: 'Total', fechados: realization.actual, objetivo: realization.targetBMW }]} barSize={40} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                          <XAxis type="number" tick={{ fontSize: 10 }} />
                          <YAxis type="category" dataKey="name" hide />
                          <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Bar dataKey="fechados" name="Fechados" fill="#1C69D4">
                            <LabelList dataKey="fechados" position="insideRight" fontSize={11} fontWeight="bold" fill="white" />
                          </Bar>
                          <Bar dataKey="objetivo" name="Objetivo" fill="#334155">
                            <LabelList dataKey="objetivo" position="insideRight" fontSize={11} fontWeight="bold" fill="white" />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="text-center mt-2">
                      <p className="text-2xl font-extrabold" style={{ color: realization.pct >= 100 ? '#16A34A' : realization.pct >= 80 ? '#F59E0B' : '#DC2626' }}>
                        {realization.pct}%
                      </p>
                      <p className="text-[9px] text-muted-foreground">{realization.actual} fechados / {realization.targetBMW} objetivo</p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* No telemóvel o ranking fica aqui, antes da tabela; nos outros ecrãs vai para a linha do Mix Modelos. */}
          {rankings && isMobile && <RankingVendedores rankings={rankings} selected={selectedResp} onClick={handleRespClick} />}

          {isMobile && (
            <div className="order-4 xl:order-none">
              <DetailTableBlock tableData={tableData} tableColumns={tableColumns} searchTerm={searchTerm} setSearchTerm={setSearchTerm} toggleSort={toggleSort} SortIcon={SortIcon} exportCSV={exportCSV} openEditor={canEditRecords ? openEditor : undefined} onNew={canEditRecords && !emNegocio ? novoNegocio : undefined} onDelete={canEditRecords ? deleteRecord : undefined} />
            </div>
          )}

          {/* Row 2 */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 xl:items-stretch">

            {/* Desktop (Negócio VN): ranking, Mix Modelos e QoR/BEV/M na mesma linha. */}
            {rankings && !isMobile && <RankingVendedores rankings={rankings} selected={selectedResp} onClick={handleRespClick} compacto className="xl:col-span-5" />}

            {/* Análise — dropdown */}
            <div className={`${emNegocio ? (rankings ? 'xl:col-span-5' : 'xl:col-span-10') : 'xl:col-span-5'} bg-card border border-border rounded-lg p-2`}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Mix Modelos</h3>
              </div>
              <div className="max-h-44 overflow-y-auto pr-1">
                <HorizontalBarList data={modelData} selected={selectedModel} onClick={handleModelClick} />
              </div>
            </div>

            {/* Método de Pagamento (não aparece no Negócio VN) */}
            {!emNegocio && <div className="xl:col-span-5 bg-card border border-border rounded-lg p-2">
              <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-1">Método de Pagamento</h3>
              <div className="flex items-center gap-2">
                <ResponsiveContainer width="50%" height={Math.max(100, finData.length * 28 + 20)}>
                  <PieChart>
                    <Tooltip formatter={(value: number, name) => [`${value} (${Math.round((Number(value) / (filtered.length || 1)) * 100)}%)`, name]} />
                    <Pie data={finData} dataKey="value" nameKey="name" outerRadius={45} stroke="hsl(var(--background))" strokeWidth={1.5}
                      onClick={(entry: any) => entry?.name && handleFinClick(entry.name)} cursor="pointer">
                      {finData.map((entry, i) => {
                        const isDimmed = selectedFin && selectedFin !== entry.name;
                        return <Cell key={entry.name} fill={entry.name === 'N/A' ? '#94A3B8' : (FIN_COLORS[entry.name] || COLORS[i % COLORS.length])} opacity={isDimmed ? 0.35 : 1} />;
                      })}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1 flex-1">
                  {finData.map((entry, i) => {
                    const isDimmed = selectedFin && selectedFin !== entry.name;
                    return (
                      <div key={entry.name} className="flex items-center gap-2 cursor-pointer" onClick={() => handleFinClick(entry.name)} style={{ opacity: isDimmed ? 0.3 : 1 }}>
                        <span className="w-2 h-2 rounded-sm flex-shrink-0" style={{ backgroundColor: entry.name === 'N/A' ? '#94A3B8' : (FIN_COLORS[entry.name] || COLORS[i % COLORS.length]) }} />
                        <span className="text-[10px] font-medium w-9">{entry.name}</span>
                        <span className="text-[10px] font-semibold w-7 text-right">{entry.value}</span>
                        <span className="text-[10px] text-muted-foreground w-10 text-right">({entry.pct}%)</span>
                      </div>
                    );
                  })}
                  <div className="border-t border-border pt-1 mt-1 flex items-center justify-between">
                    <span className="text-[10px] font-semibold">Total</span>
                    <span className="text-[10px] font-bold">{filtered.length}</span>
                  </div>
                </div>
              </div>
            </div>}

            {/* QoR + BEV + M */}
            <div className="xl:col-span-2 grid grid-cols-3 gap-2 xl:flex xl:flex-col">
              <ClickableDonutCard title="QoR" count={qorCount} total={filtered.length} color="#F59E0B" isActive={selectedQor === true} onClick={handleQorClick} />
              <ClickableDonutCard title="BEV" count={bevCount} total={filtered.length} color="#16A34A" isActive={selectedBev === true} onClick={handleBevClick} />
              <ClickableDonutCard title="M" count={mCount} total={filtered.length} color="#8B5CF6" isActive={selectedM === true} onClick={handleMClick} />
            </div>
          </div>

          {!isMobile && (
            <DetailTableBlock tableData={tableData} tableColumns={tableColumns} searchTerm={searchTerm} setSearchTerm={setSearchTerm} toggleSort={toggleSort} SortIcon={SortIcon} exportCSV={exportCSV} openEditor={canEditRecords ? openEditor : undefined} onNew={canEditRecords && !emNegocio ? novoNegocio : undefined} onDelete={canEditRecords ? deleteRecord : undefined} />
          )}
        </div>
      </div>
    </div>
  );
}

type Ranking = { titulo: string; linhas: { resp: string; n: number }[] };

/** Dois rankings de vendedores (negócios fechados): trimestre e ano em curso, até hoje. Clicar filtra. */
function RankingVendedores({ rankings, selected, onClick, compacto = false, className = '' }: {
  rankings: { trimestre: Ranking; ano: Ranking }; selected: string | null; onClick: (resp: string) => void;
  /** Ao lado do Mix Modelos (desktop): listas com scroll na altura da linha. */
  compacto?: boolean; className?: string;
}) {
  const MEDALHA = ['#D4A017', '#9CA3AF', '#B87333'];
  // Condensado (dez/2026): linhas juntas, sem espaço desperdiçado entre as barras.
  const lista = (r: Ranking) => {
    const max = r.linhas[0]?.n || 1;
    const total = r.linhas.reduce((s, l) => s + l.n, 0);
    return (
      <div className="min-w-0">
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2">
          <h4 className="text-[11px] font-semibold text-foreground">{r.titulo}</h4>
          <span className="text-[10px] text-muted-foreground tabular-nums">{total} negócios</span>
        </div>
        {r.linhas.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-muted-foreground">Sem negócios.</p>
        ) : (
          <ol className={`space-y-0 ${compacto ? 'max-h-44 overflow-y-auto pr-1' : ''}`}>
            {r.linhas.map((l, i) => {
              const dim = !!selected && selected !== l.resp;
              return (
                <li key={l.resp}>
                  <button type="button" onClick={() => onClick(l.resp)} aria-pressed={selected === l.resp}
                    className="flex w-full items-center gap-1.5 rounded px-1 py-px text-left leading-none hover:bg-muted/60" style={{ opacity: dim ? 0.35 : 1 }}>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold tabular-nums"
                      style={i < 3 ? { background: MEDALHA[i], color: 'white' } : undefined}>{i + 1}</span>
                    <span className={`w-12 shrink-0 truncate text-[11px] ${selected === l.resp ? 'font-bold' : 'font-medium'}`}>{l.resp}</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-sm bg-muted">
                      <span className="block h-full rounded-sm bg-[#1C69D4]" style={{ width: `${(l.n / max) * 100}%` }} />
                    </span>
                    <span className="w-7 text-right text-[11px] font-bold tabular-nums">{l.n}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    );
  };
  return (
    <div className={`bg-card border border-border rounded-lg p-2 ${className}`}>
      <div className="mb-2 flex items-center gap-1.5">
        <Trophy className="h-3.5 w-3.5 text-primary" />
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Ranking de vendedores · negócios fechados</h3>
      </div>
      <div className={`grid md:grid-cols-2 ${compacto ? 'gap-3' : 'gap-4'}`}>
        {lista(rankings.trimestre)}
        {lista(rankings.ano)}
      </div>
    </div>
  );
}

function DetailTableBlock({ tableData, tableColumns, searchTerm, setSearchTerm, toggleSort, SortIcon, exportCSV, openEditor, onNew, onDelete }: {
  tableData: any[]; tableColumns: [SortKey, string][]; searchTerm: string; setSearchTerm: (v: string) => void;
  toggleSort: (k: SortKey) => void; SortIcon: React.FC<{ col: SortKey }>; exportCSV: () => void;
  openEditor?: (id: string) => void;
  onNew?: () => void;
  onDelete?: (id: string) => Promise<unknown> | void;
}) {
  return (
    <div className="bg-card border border-border rounded-lg">
      <div className="px-2 py-1.5 border-b border-border flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Detalhe ({tableData.length})</h3>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-48">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input placeholder="Pesquisar..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="h-7 pl-7 text-[11px]" />
          </div>
          <ImportarButton />
          <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={exportCSV}>
            <Download className="h-3 w-3" />CSV
          </Button>
          {onNew && (
            <Button size="sm" className="h-7 gap-1 text-[11px]" onClick={onNew}>
              <Plus className="h-3 w-3" />Novo negócio
            </Button>
          )}
        </div>
      </div>
      <div className="overflow-auto max-h-[60vh] relative">
        <table className="w-full caption-bottom text-sm">
          <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_hsl(var(--border))]">
            <tr className="text-[10px]">
              {tableColumns.map(([key, label]) => (
                <th key={key} className="h-9 px-3 text-left align-middle font-medium text-muted-foreground cursor-pointer select-none hover:text-foreground whitespace-nowrap bg-card" onClick={() => toggleSort(key)}>
                  <span className="inline-flex items-center">{label}<SortIcon col={key} /></span>
                </th>
              ))}
              {onDelete && <th className="h-9 w-8 bg-card" aria-label="Ações" />}
            </tr>
          </thead>
          <tbody>
            {tableData.map((r, i) => (
              <tr key={i} onClick={() => r.id && openEditor?.(r.id)} title={openEditor ? 'Clicar para editar' : undefined} className={`text-[11px] border-b border-border transition-colors hover:bg-muted/50${openEditor ? ' cursor-pointer' : ''}`}>
                <td className="px-3 py-1 font-medium whitespace-nowrap">{r.resp}</td>
                <td className="px-3 py-1">{r.type}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.model}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.version}</td>
                <td className="px-3 py-1 max-w-[120px] truncate" title={r.cliente}>{r.cliente}</td>
                <td className="px-3 py-1">{r.fin}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.biz}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.enc}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.chas}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.mat}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.neg)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.dmat)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.date298)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.dfat)}</td>
                {onDelete && <td className="px-2 py-1 text-right">{r.id && <RowDeleteButton onDelete={() => onDelete(r.id)} />}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function normalizeMonthKey(mes: string): string | null {
  if (!mes) return null;
  if (/^\d{4}\/\d{2}$/.test(mes)) return mes;
  const d = new Date(mes);
  if (!isNaN(d.getTime())) return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  const ptMonths: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
  const match = mes.match(/^(\w{3})\W*(\d{4})$/i);
  if (match) { const m = ptMonths[match[1].toLowerCase()]; if (m) return `${match[2]}/${String(m).padStart(2, '0')}`; }
  const match2 = mes.match(/^(\d{1,2})\/(\d{4})$/);
  if (match2) return `${match2[2]}/${String(Number(match2[1])).padStart(2, '0')}`;
  return null;
}

function ClickableDonutCard({ title, count, total, color, isActive, onClick }: {
  title: string; count: number; total: number; color: string; isActive: boolean; onClick: () => void;
}) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  const pieData = [{ name: title, value: count }, { name: 'Outros', value: Math.max(0, total - count) }];
  return (
    <div className={`bg-card border rounded-lg p-2 cursor-pointer transition-all flex flex-col justify-center xl:flex-1 xl:min-h-0 ${isActive ? 'border-primary ring-1 ring-primary' : 'border-border'}`} onClick={onClick}>
      <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-0.5">{comQoR(title)}</h3>
      <div className="flex items-center gap-2">
        <ResponsiveContainer width={50} height={50}>
          <PieChart>
            <Pie data={pieData} innerRadius={15} outerRadius={22} dataKey="value" strokeWidth={0}>
              <Cell fill={color} /><Cell fill="hsl(var(--border))" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div>
          <p className="text-lg font-bold" style={{ color }}>{count}</p>
          <p className="text-[10px] text-muted-foreground">{pct}% do total</p>
        </div>
      </div>
    </div>
  );
}
