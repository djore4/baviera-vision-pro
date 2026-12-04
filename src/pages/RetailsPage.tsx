import { useMemo, useState, useCallback } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useData } from '@/contexts/DataContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { usePermissions } from '@/contexts/PermissionsContext';
import PedirMatriculaButton from '@/components/PedirMatriculaButton';
import { PeriodFilter } from '@/components/PeriodFilter';
import { FiltrosToggle } from '@/components/FiltrosToggle';
import { RetomaFilter, FlagsFilter, GarantiaFilter, TipoFilter, StatusFilter } from '@/components/RetomaFilter';
import { ParkFilter } from '@/components/ExtraFilters';
import { LeadCmeCell } from '@/components/LeadCmeCell';
import { useLeadsCme } from '@/hooks/useLeadsCme';
import { ajusteRetails, formatDate, getCurrentWeek, getDeliveryMonth, isRetailType } from '@/lib/viaturas';
import { seasonalFlags } from '@/lib/seasonal';
import { ArrowUpDown, ArrowUp, ArrowDown, Search, Download } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LabelList,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ImportarButton from '@/components/ImportarButton';

const COLORS = ['#1C69D4', '#16A34A', '#DC2626', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#6366F1'];
const FIN_COLORS: Record<string, string> = { PP: '#1C69D4', FS: '#16A34A', Fext: '#F59E0B', Fint: '#8B5CF6' };
const STATUS_COLORS: Record<string, string> = { Retail: '#1C69D4', Matricula: '#06B6D4', Carteira: '#F59E0B' };
/* Rótulos de apresentação dos estados (o valor guardado mantém-se sem acento). */
const STATUS_LABELS: Record<string, string> = { Retail: 'Retail', Matricula: 'Matrícula', Carteira: 'Carteira' };

type SortKey = 'resp' | 'gar' | 'status' | 'type' | 'model' | 'version' | 'week198' | 'cliente' | 'fin' | 'date298' | 'biz' | 'enc' | 'chas' | 'mat' | 'neg' | 'dmat' | 'dfat';
type SortDir = 'asc' | 'desc';

export default function RetailsPage() {
  const { filteredControl, data, filter } = useData();
  const { openEditor } = useRecordEditor();
  // Espelha a política RLS de control_records: escreve quem edita Dados ou Database.
  const { canEdit } = usePermissions();
  const canEditRecords = canEdit('dados') || canEdit('database');
  const isMobile = useIsMobile();
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [selectedResps, setSelectedResps] = useState<Set<string>>(new Set());
  const [selectedFin, setSelectedFin] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [selectedQor, setSelectedQor] = useState<boolean | null>(null);
  const [selectedBev, setSelectedBev] = useState<boolean | null>(null);
  const [selectedM, setSelectedM] = useState<boolean | null>(null);
  const [selectedRet, setSelectedRet] = useState<boolean | null>(null);
  const [selectedGar, setSelectedGar] = useState<'GAR' | 'nGAR' | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(new Set());
  const [selectedPark, setSelectedPark] = useState<boolean>(false);
  const [selectedStatus, setSelectedStatus] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>('date298');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [searchTerm, setSearchTerm] = useState('');

  // VP aparece sempre nas tabelas (conta para faturas) mas nunca soma retail:
  // ver isRetailType nos segmentos "Retail" e nos gauges.
  const baseRecords = useMemo(() =>
    filteredControl.filter(r => ['Carteira', 'Matricula', 'Retail'].includes(r.status) && (isRetailType(r.type) || r.type === 'VP')),
    [filteredControl]);

  // Tudo menos o filtro de responsável: alimenta o gráfico por responsável, que
  // mantém todas as barras e esbate as não selecionadas.
  const filteredSemResp = useMemo(() => {
    let result = baseRecords;
    if (selectedFin) result = result.filter(r => selectedFin === 'N/A' ? !r.fin : r.fin === selectedFin);
    if (selectedModel) result = result.filter(r => r.model === selectedModel);
    if (selectedQor !== null) result = result.filter(r => (r.qor === 1) === selectedQor);
    if (selectedBev !== null) result = result.filter(r => (r.bev === 1) === selectedBev);
    if (selectedM !== null) result = result.filter(r => (r.mPerf === 1) === selectedM);
    if (selectedRet !== null) result = result.filter(r => (r.ret === 1) === selectedRet);
    if (selectedGar) result = result.filter(r => r.gar === selectedGar);
    if (selectedTypes.size > 0) result = result.filter(r => selectedTypes.has(r.type));
    if (selectedPark) result = result.filter(r => r.week198.toUpperCase().includes('P') && r.status !== 'Retail');
    if (selectedStatus.size > 0) result = result.filter(r => selectedStatus.has(r.status));
    return result;
  }, [baseRecords, selectedFin, selectedModel, selectedQor, selectedBev, selectedM, selectedRet, selectedGar, selectedTypes, selectedPark, selectedStatus]);

  const filtered = useMemo(
    () => selectedResps.size > 0 ? filteredSemResp.filter(r => selectedResps.has(r.resp)) : filteredSemResp,
    [filteredSemResp, selectedResps],
  );

  const respDimmed = (resp: string) => selectedResps.size > 0 && !selectedResps.has(resp);

  const statusByResp = useMemo(() => {
    const map: Record<string, { resp: string; Carteira: number; Matricula: number; Retail: number; total: number }> = {};
    filteredSemResp.forEach(r => {
      if (!map[r.resp]) map[r.resp] = { resp: r.resp, Carteira: 0, Matricula: 0, Retail: 0, total: 0 };
      if (r.status === 'Carteira') map[r.resp].Carteira++;
      else if (r.status === 'Matricula') map[r.resp].Matricula++;
      else if (r.status === 'Retail') {
        // VP não soma retail.
        if (!isRetailType(r.type)) return;
        map[r.resp].Retail++;
      }
      map[r.resp].total++;
    });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filteredSemResp]);

  // Somatório por estado (respeita a seleção de responsáveis), mostrado na legenda.
  const statusTotals = useMemo(() => {
    const t: Record<string, number> = { Retail: 0, Matricula: 0, Carteira: 0 };
    statusByResp.forEach(d => {
      if (respDimmed(d.resp)) return;
      t.Retail += d.Retail; t.Matricula += d.Matricula; t.Carteira += d.Carteira;
    });
    return t;
  }, [statusByResp, selectedResps]);


  const selectedMonthKeys = useMemo(() => {
    const keys = new Set<string>();
    if (filter.months.length > 0) filter.months.forEach(fm => keys.add(`${Math.floor(fm / 100)}/${String(fm % 100).padStart(2, '0')}`));
    else if (filter.years.length > 0) filter.years.forEach(y => { for (let m = 1; m <= 12; m++) keys.add(`${y}/${String(m).padStart(2, '0')}`); });
    return keys;
  }, [filter]);

  const realization = useMemo(() => {
    const empty = { faturas: 0, retails: 0, faturasPrevisao: 0, retailsPrevisao: 0, targetCaetano: 0, targetBMW: 0, faturasPct: 0, retailsPct: 0, faturasPrevPct: 0, retailsPrevPct: 0 };
    if (!data) return empty;
    const matchingObj = data.objetivosTotal.filter(o => {
      if (selectedMonthKeys.size === 0) return true;
      if (selectedMonthKeys.has(o.mes)) return true;
      const normalized = normalizeMonthKey(o.mes);
      return normalized ? selectedMonthKeys.has(normalized) : false;
    });
    const targetCaetano = matchingObj.reduce((s, o) => s + o.orcado, 0); // objetivo Caetano (GSC)
    const targetBMW = matchingObj.reduce((s, o) => s + o.range2, 0);     // objetivo BMW

    // Conta as datas (fatura / retail) que caem no período selecionado.
    const inPeriod = (d: Date | null) => {
      if (!d) return false;
      if (selectedMonthKeys.size === 0) return true;
      return selectedMonthKeys.has(`${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`);
    };
    const monthInPeriod = (key: string) => selectedMonthKeys.size === 0 || selectedMonthKeys.has(key);
    // Regra de negócio: os VP contam para FATURAS mas NÃO para RETAILS. Os
    // retails são VN/VD/RMK (igual ao resto da página — baseRecords/tabela).
    // Faz parte da previsão: já realizado (date298 no período) ou carteira/
    // matrícula com mês de entrega previsto para o período.
    const inPrevisao = (r: typeof data.control[number]) => {
      if (inPeriod(r.date298)) return true;
      if (r.status === 'Carteira' || r.status === 'Matricula') return monthInPeriod(getDeliveryMonth(r));
      return false;
    };

    // Retails realizados: viaturas com retail feito (estado "Retail") posicionadas
    // no mês pela mesma regra do gráfico de barras — getDeliveryMonth (MÊS1 é a
    // autoridade, 298 é o recurso). Assim o "Atual" bate certo com o segmento
    // "Retail" das barras (baseRecords), em vez de contar por mês de data 298.
    const isRetailNoPeriodo = (r: typeof data.control[number]) =>
      isRetailType(r.type) && r.status === 'Retail' && monthInPeriod(getDeliveryMonth(r));
    // Previsão de retails = total posicionado no mês (Retail já feito + Carteira/
    // Matrícula previstas) — igual ao total das barras do gráfico.
    const isRetailPrevisto = (r: typeof data.control[number]) =>
      isRetailType(r.type) && ['Retail', 'Carteira', 'Matricula'].includes(r.status)
      && monthInPeriod(getDeliveryMonth(r));

    const faturas = data.control.filter(r => inPeriod(r.dfat)).length;                                  // todos (inclui VP)
    const retails = data.control.filter(isRetailNoPeriodo).length + ajusteRetails(selectedMonthKeys); // inclui ajustes excecionais                                    // só VN/VD/RMK, estado Retail
    const faturasPrevisao = data.control.filter(inPrevisao).length;                                     // todos (inclui VP)
    const retailsPrevisao = data.control.filter(isRetailPrevisto).length;                               // só VN/VD/RMK

    // Faturas vs objetivo Caetano; Retails vs objetivo BMW.
    const faturasPct = targetCaetano ? Math.round((faturas / targetCaetano) * 100) : 0;
    const retailsPct = targetBMW ? Math.round((retails / targetBMW) * 100) : 0;
    // Previsão em % do objetivo de cada gráfico (para o ponto no gauge).
    const faturasPrevPct = targetCaetano ? Math.round((faturasPrevisao / targetCaetano) * 100) : 0;
    const retailsPrevPct = targetBMW ? Math.round((retailsPrevisao / targetBMW) * 100) : 0;
    return { faturas, retails, faturasPrevisao, retailsPrevisao, targetCaetano, targetBMW, faturasPct, retailsPct, faturasPrevPct, retailsPrevPct };
  }, [data, selectedMonthKeys]);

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
  const parkCount = useMemo(() => filtered.filter(r => r.week198.toUpperCase().includes('P') && r.status !== 'Retail').length, [filtered]);

  const tableData = useMemo(() => {
    let rows = [...filtered];
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      rows = rows.filter(r =>
        r.resp.toLowerCase().includes(term) || r.status.toLowerCase().includes(term) ||
        r.type.toLowerCase().includes(term) || r.model.toLowerCase().includes(term) ||
        r.cliente.toLowerCase().includes(term) || r.fin.toLowerCase().includes(term) ||
        r.gar.toLowerCase().includes(term) || r.biz.toLowerCase().includes(term) ||
        r.enc.toLowerCase().includes(term) || r.chas.toLowerCase().includes(term) || r.mat.toLowerCase().includes(term)
      );
    }
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'resp': cmp = a.resp.localeCompare(b.resp); break;
        case 'gar': cmp = a.gar.localeCompare(b.gar); break;
        case 'status': cmp = a.status.localeCompare(b.status); break;
        case 'type': cmp = a.type.localeCompare(b.type); break;
        case 'model': cmp = a.model.localeCompare(b.model); break;
        case 'version': cmp = (a.version || '').localeCompare(b.version || ''); break;
        case 'week198': cmp = (a.week198 || '').localeCompare(b.week198 || ''); break;
        case 'cliente': cmp = a.cliente.localeCompare(b.cliente); break;
        case 'fin': cmp = a.fin.localeCompare(b.fin); break;
        case 'biz': cmp = a.biz.localeCompare(b.biz); break;
        case 'enc': cmp = a.enc.localeCompare(b.enc); break;
        case 'chas': cmp = a.chas.localeCompare(b.chas); break;
        case 'mat': cmp = a.mat.localeCompare(b.mat); break;
        case 'neg': cmp = (a.neg?.getTime() || 0) - (b.neg?.getTime() || 0); break;
        case 'dmat': cmp = (a.dmat?.getTime() || 0) - (b.dmat?.getTime() || 0); break;
        case 'date298': cmp = (a.date298?.getTime() || 0) - (b.date298?.getTime() || 0); break;
        case 'dfat': cmp = (a.dfat?.getTime() || 0) - (b.dfat?.getTime() || 0); break;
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

  const handleRespClick = useCallback((resp: string, ctrlKey = false) => {
    setSelectedResps(prev => {
      const next = new Set(prev);
      if (ctrlKey) { if (next.has(resp)) next.delete(resp); else next.add(resp); }
      else { if (next.size === 1 && next.has(resp)) next.clear(); else { next.clear(); next.add(resp); } }
      return next;
    });
  }, []);

  const handleFinClick = useCallback((f: string) => { toggle(setSelectedFin, f, null as string | null); }, []);
  const handleModelClick = useCallback((n: string) => { toggle(setSelectedModel, n, null as string | null); }, []);
  const handleQorClick = useCallback(() => { setSelectedQor(prev => prev === true ? null : true); }, []);
  const handleBevClick = useCallback(() => { setSelectedBev(prev => prev === true ? null : true); }, []);
  const handleMClick = useCallback(() => { setSelectedM(prev => prev === true ? null : true); }, []);
  const handleStatusClick = useCallback((s: string) => {
    setSelectedStatus(prev => { const next = new Set(prev); if (next.has(s)) next.delete(s); else next.add(s); return next; });
  }, []);
  const handleLegendClick = (e: any) => { if (e?.value) handleStatusClick(e.value); };

  const exportCSV = useCallback(() => {
    const headers = ['RESP', 'GAR', 'STATUS', 'TIPO', 'MODELO', 'VERSÃO', '198', 'CLIENTE', 'FIN', 'Bizagi', 'Encomenda', 'Chassis', 'Matrícula', 'Data Negócio', 'Data Matrícula', 'Data Retail', 'Data Fatura'];
    const rows = tableData.map(r => [r.resp, r.gar === 'GAR' ? 'Certo' : 'Incerto', r.status, r.type, r.model, r.version, r.week198, r.cliente, r.fin, r.biz, r.enc, r.chas, r.mat, formatDate(r.neg), formatDate(r.dmat), formatDate(r.date298), formatDate(r.dfat)]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `detalhe_retails_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }, [tableData]);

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

  const tableColumns: [SortKey, string][] = [
    ['resp', 'Resp'], ['status', 'Status'], ['type', 'Tipo'],
    ['model', 'Modelo'], ['version', 'Versão'], ['week198', '198'], ['cliente', 'Cliente'],
    ['fin', 'Pag'], ['biz', 'Bizagi'], ['enc', 'Encomenda'], ['chas', 'Chassis'], ['mat', 'Matrícula'],
    ['neg', 'Data Fecho'], ['dmat', 'Data Matrícula'], ['date298', 'Data Retail'], ['dfat', 'Data Fatura'],
  ];

  const activeFilters = [
    selectedResps.size > 0 && `Resp: ${Array.from(selectedResps).join(', ')}`,
    selectedFin && `Fin: ${selectedFin}`,
    selectedModel && `Modelo: ${selectedModel}`,
    selectedQor !== null && 'QoR',
    selectedBev !== null && 'BEV',
    selectedM !== null && 'M',
    selectedRet !== null && `Retoma: ${selectedRet ? 'Com' : 'Sem'}`,
    selectedGar && `Garantia: ${selectedGar}`,
    selectedTypes.size > 0 && `Tipo: ${Array.from(selectedTypes).join(', ')}`,
    selectedPark && 'Parque',
    selectedStatus.size > 0 && `Estado: ${Array.from(selectedStatus).join(', ')}`,
  ].filter(Boolean) as string[];

  const clearFilter = (type: string) => {
    if (type === 'resp') setSelectedResps(new Set());
    if (type === 'fin') setSelectedFin(null);
    if (type === 'model') setSelectedModel(null);
    if (type === 'qor') setSelectedQor(null);
    if (type === 'bev') setSelectedBev(null);
    if (type === 'm') setSelectedM(null);
    if (type === 'ret') setSelectedRet(null);
    if (type === 'gar') setSelectedGar(null);
    if (type === 'tipo') setSelectedTypes(new Set());
    if (type === 'park') setSelectedPark(false);
    if (type === 'status') setSelectedStatus(new Set());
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
      <FiltrosToggle open={filtrosAbertos} onToggle={() => setFiltrosAbertos(o => !o)} count={activeFilters.length} />
      <div className="flex flex-col lg:flex-row gap-3">

        {/* Left column (filtros escondidos por omissão) */}
        {filtrosAbertos && <div className="w-full lg:w-44 flex-shrink-0 space-y-2">
          <PeriodFilter>
            <div className="space-y-2 border-t border-border pt-3">
              <StatusFilter value={selectedStatus} onChange={setSelectedStatus} />
              <RetomaFilter value={selectedRet} onChange={setSelectedRet}
                labelAction={<ParkFilter active={selectedPark} count={parkCount} onToggle={() => setSelectedPark(prev => !prev)} />} />
              <TipoFilter value={selectedTypes} onChange={setSelectedTypes} />
              <GarantiaFilter value={selectedGar} onChange={setSelectedGar} />
              <FlagsFilter flags={[
                { label: 'BEV', value: selectedBev, onChange: setSelectedBev },
                { label: 'QoR', value: selectedQor, onChange: setSelectedQor },
                { label: 'M', value: selectedM, onChange: setSelectedM },
              ]} />
            </div>
          </PeriodFilter>

          {activeFilters.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground font-medium">Filtros ativos:</span>
              {selectedResps.size > 0 && (
                <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => setSelectedResps(new Set())}>
                  {Array.from(selectedResps).join(', ')} x
                </Badge>
              )}
              {selectedFin && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('fin')}>{selectedFin} x</Badge>}
              {selectedModel && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('model')}>{selectedModel} x</Badge>}
              {selectedQor !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('qor')}>QoR x</Badge>}
              {selectedBev !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('bev')}>BEV x</Badge>}
              {selectedM !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('m')}>M x</Badge>}
              {selectedTypes.size > 0 && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('tipo')}>Tipo: {Array.from(selectedTypes).join(', ')} x</Badge>}
              {selectedGar && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('gar')}>Garantia: {selectedGar} x</Badge>}
              {selectedRet !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('ret')}>Retoma: {selectedRet ? 'Com' : 'Sem'} x</Badge>}
              {selectedPark && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('park')}>Parque x</Badge>}
              {selectedStatus.size > 0 && <Badge variant="secondary" className="text-[10px] cursor-pointer justify-between" onClick={() => clearFilter('status')}>Estado: {Array.from(selectedStatus).map(s => STATUS_LABELS[s] ?? s).join(', ')} x</Badge>}
            </div>
          )}
        </div>}

        {/* Main content */}
        <div className="flex-1 min-w-0 space-y-2">

          {/* Row 1 */}
          <div className="grid grid-cols-1 xl:grid-cols-8 gap-2">
            <div className="xl:col-span-4 bg-card border border-border rounded-lg p-2 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Status por Responsável</h3>
                {/* Atual / Previsão, mesmos valores e cores dos gauges de realização. */}
                <div className="flex items-center gap-1.5">
                  {[
                    { label: 'Retails', color: '#1C69D4', atual: realization.retails, prev: realization.retailsPrevisao },
                    { label: 'Faturas', color: '#16A34A', atual: realization.faturas, prev: realization.faturasPrevisao },
                  ].map(k => (
                    <span key={k.label} className="text-[11px] font-semibold px-2 py-0.5 rounded tabular-nums"
                      style={{ color: k.color, background: `${k.color}1A` }}
                      title={`${k.label}: atual / previsão`}>
                      {k.label} <b className="text-sm">{k.atual}</b><span className="text-muted-foreground">/{k.prev}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex-1 min-h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusByResp} maxBarSize={72} margin={{ top: 16, right: 8, left: -8, bottom: 0 }}
                  onClick={(chartData: any, event: any) => {
                    const resp = chartData?.activePayload?.[0]?.payload?.resp;
                    if (resp) handleRespClick(resp, event?.ctrlKey || event?.metaKey);
                  }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="resp" tick={({ x, y, payload }: { x: number; y: number; payload: { value: string } }) => (
                    <text x={x} y={y + 12} textAnchor="middle" fontSize={10} cursor="pointer" fill="hsl(var(--foreground))"
                      opacity={respDimmed(payload.value) ? 0.35 : 1} fontWeight={selectedResps.has(payload.value) ? 'bold' : 'normal'}>{payload.value}</text>
                  )} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip cursor={false} contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                  <Legend wrapperStyle={{ fontSize: 11, cursor: 'pointer' }} onClick={handleLegendClick}
                    formatter={(value: string) => (
                      <span style={{ opacity: selectedResps.size > 0 && !selectedResps.has(value) ? 0.3 : 1, fontWeight: selectedResps.has(value) ? 'bold' : 'normal' }}>
                        {STATUS_LABELS[value] ?? value} ({statusTotals[value] ?? 0})
                      </span>
                    )} />
                  <Bar dataKey="Retail" stackId="a" fill={STATUS_COLORS.Retail} cursor="pointer" opacity={selectedStatus.size > 0 && !selectedStatus.has('Retail') ? 0.2 : 1}>
                    {statusByResp.map(d => <Cell key={d.resp} fill={STATUS_COLORS.Retail} opacity={respDimmed(d.resp) ? 0.2 : 1} />)}
                  </Bar>
                  <Bar dataKey="Matricula" stackId="a" fill={STATUS_COLORS.Matricula} cursor="pointer" opacity={selectedStatus.size > 0 && !selectedStatus.has('Matricula') ? 0.2 : 1}>
                    {statusByResp.map(d => <Cell key={d.resp} fill={STATUS_COLORS.Matricula} opacity={respDimmed(d.resp) ? 0.2 : 1} />)}
                  </Bar>
                  <Bar dataKey="Carteira" stackId="a" fill={STATUS_COLORS.Carteira} cursor="pointer" opacity={selectedStatus.size > 0 && !selectedStatus.has('Carteira') ? 0.2 : 1}>
                    {statusByResp.map(d => <Cell key={d.resp} fill={STATUS_COLORS.Carteira} opacity={respDimmed(d.resp) ? 0.2 : 1} />)}
                    <LabelList dataKey="total" position="top" fontSize={9} fontWeight="bold" fill="hsl(var(--foreground))" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-4">
              <div className="bg-gradient-to-br from-primary/5 to-primary/15 border-2 border-primary/30 rounded-lg p-3 h-full flex flex-col">
                <p className="text-xs font-bold text-primary uppercase mb-2 tracking-wide text-center">Realização vs Objetivo</p>
                <div className="grid grid-cols-2 flex-1">
                  {/* Faturas vs objetivo Caetano */}
                  <div className="flex flex-col items-center justify-between pr-3 border-r-2 border-dashed border-primary/30">
                    <p className="text-xs font-bold uppercase tracking-wide" style={{ color: '#16A34A' }}>Faturas</p>
                    <GaugeSimple value={realization.faturasPct} previsaoPct={realization.faturasPrevPct} size="lg" />
                    <div className="grid grid-cols-3 gap-1 w-full text-center mt-1">
                      <div><p className="text-base font-bold text-foreground">{realization.targetCaetano}</p><p className="text-[9px] text-muted-foreground">Orçamento</p></div>
                      <div><p className="text-base font-extrabold" style={{ color: '#16A34A' }}>{realization.faturas}</p><p className="text-[9px] text-muted-foreground">Atual</p></div>
                      <div><p className="text-base font-bold text-muted-foreground">{realization.faturasPrevisao}</p><p className="text-[9px] text-muted-foreground">Previsão</p></div>
                    </div>
                  </div>
                  {/* Retails vs objetivo BMW */}
                  <div className="flex flex-col items-center justify-between pl-3">
                    <p className="text-xs font-bold uppercase tracking-wide" style={{ color: '#1C69D4' }}>Retails</p>
                    <GaugeSimple value={realization.retailsPct} previsaoPct={realization.retailsPrevPct} size="lg" />
                    <div className="grid grid-cols-4 gap-1 w-full text-center mt-1">
                      <div><p className="text-base font-bold text-foreground">{realization.targetBMW}</p><p className="text-[9px] text-muted-foreground">BMW</p></div>
                      <div><p className="text-base font-extrabold" style={{ color: '#1C69D4' }}>{realization.retails}</p><p className="text-[9px] text-muted-foreground">Atual</p></div>
                      <div><p className="text-base font-bold text-muted-foreground">{realization.retailsPrevisao}</p><p className="text-[9px] text-muted-foreground">Previsão</p></div>
                      <div><p className="text-base font-bold text-foreground">{Math.ceil(realization.targetBMW * 1.1)}</p><p className="text-[9px] text-muted-foreground">110%</p></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {isMobile && (
            <DetailTableBlock tableData={tableData} tableColumns={tableColumns} searchTerm={searchTerm} setSearchTerm={setSearchTerm} toggleSort={toggleSort} SortIcon={SortIcon} exportCSV={exportCSV} openEditor={canEditRecords ? openEditor : undefined} />
          )}

          {/* Row 2 */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 xl:items-stretch">
            <div className="xl:col-span-5 bg-card border border-border rounded-lg p-2">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Mix Modelos</h3>
              </div>
              <div className="max-h-44 overflow-y-auto pr-1">
                <HorizontalBarList data={modelData} selected={selectedModel} onClick={handleModelClick} />
              </div>
            </div>

            <div className="xl:col-span-5 bg-card border border-border rounded-lg p-2">
              <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-1">Método de Pagamento</h3>
              <div className="flex items-center gap-2">
                <ResponsiveContainer width="50%" height={Math.max(140, finData.length * 32 + 20)}>
                  <PieChart>
                    <Tooltip formatter={(value: number, name) => [`${value} (${Math.round((Number(value) / (filtered.length || 1)) * 100)}%)`, name]} />
                    <Pie data={finData} dataKey="value" nameKey="name" outerRadius={60} stroke="hsl(var(--background))" strokeWidth={1.5}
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
            </div>

            <div className="xl:col-span-2 grid grid-cols-3 gap-2 xl:flex xl:flex-col">
              <ClickableDonutCard title="QoR" count={qorCount} total={filtered.length} color="#F59E0B" isActive={selectedQor === true} onClick={handleQorClick} />
              <ClickableDonutCard title="BEV" count={bevCount} total={filtered.length} color="#16A34A" isActive={selectedBev === true} onClick={handleBevClick} />
              <ClickableDonutCard title="M" count={mCount} total={filtered.length} color="#8B5CF6" isActive={selectedM === true} onClick={handleMClick} />
            </div>
          </div>

          {!isMobile && (
            <DetailTableBlock tableData={tableData} tableColumns={tableColumns} searchTerm={searchTerm} setSearchTerm={setSearchTerm} toggleSort={toggleSort} SortIcon={SortIcon} exportCSV={exportCSV} openEditor={canEditRecords ? openEditor : undefined} />
          )}
        </div>
      </div>
    </div>
  );
}

function DetailTableBlock({ tableData, tableColumns, searchTerm, setSearchTerm, toggleSort, SortIcon, exportCSV, openEditor }: {
  tableData: any[]; tableColumns: [SortKey, string][]; searchTerm: string; setSearchTerm: (v: string) => void;
  toggleSort: (k: SortKey) => void; SortIcon: React.FC<{ col: SortKey }>; exportCSV: () => void;
  openEditor?: (id: string) => void;
}) {
  const leadsCme = useLeadsCme();
  return (
    <div className="bg-card border border-border rounded-lg">
      <div className="px-2 py-1.5 border-b border-border flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Detalhe ({tableData.length})</h3>
          <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary sm:text-[11px]">
            Semana {getCurrentWeek()}{seasonalFlags().fridayPM && <span className="hidden sm:inline"> · Bom fim de semana 🎉</span>}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-48">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input placeholder="Pesquisar..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="h-7 pl-7 text-[11px]" />
          </div>
          <ImportarButton />
          <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={exportCSV}>
            <Download className="h-3 w-3" />CSV
          </Button>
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
              <th className="h-9 px-3 text-left align-middle font-medium text-muted-foreground whitespace-nowrap bg-card" title="Lead CME (wallbox BMW): só BEV">Lead CME</th>
            </tr>
          </thead>
          <tbody>
            {tableData.map((r, i) => (
              <tr key={i} onClick={() => r.id && openEditor?.(r.id)} title={openEditor ? 'Clicar para editar' : undefined} className={`text-[11px] border-b border-border transition-colors hover:bg-muted/50${openEditor ? ' cursor-pointer' : ''}`}>
                <td className="px-3 py-1 font-medium whitespace-nowrap">{r.resp}</td>
                <td className="px-3 py-1 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: STATUS_COLORS[r.status] || '#888' }} />
                    {STATUS_LABELS[r.status] ?? r.status}
                  </span>
                </td>
                <td className="px-3 py-1">{r.type}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.model}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.version}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.week198}</td>
                <td className="px-3 py-1 max-w-[120px] truncate" title={r.cliente}>{r.cliente}</td>
                <td className="px-3 py-1">{r.fin}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.biz}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.enc}</td>
                <td className="px-3 py-1 whitespace-nowrap">{r.chas}</td>
                <td className="px-3 py-1 whitespace-nowrap">
                  {r.status === 'Carteira'
                    ? (r.matPedidaEm
                      ? <span className="inline-flex items-center rounded border border-green-500/40 bg-green-500/10 px-2 py-1 text-[10px] font-medium text-green-600"
                          title={`Resposta "matrícula pedida" recebida a ${formatDate(r.matPedidaEm)}`}>
                          Matrícula pedida · {formatDate(r.matPedidaEm)}
                        </span>
                      : <PedirMatriculaButton record={{ cliente: r.cliente, enc: r.enc, chas: r.chas, biz: r.biz, fin: r.fin, ret: r.ret }} />)
                    : r.mat}
                </td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.neg)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.dmat)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.date298)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.dfat)}</td>
                <td className="px-3 py-1 whitespace-nowrap"><LeadCmeCell record={r} leads={leadsCme} /></td>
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

function GaugeSimple({ value, retailPct, previsaoPct, size = 'sm' }: { value: number; retailPct?: number; previsaoPct?: number; size?: 'sm' | 'lg' }) {
  // Escala fixa a 120% — o arco, as zonas e a marca dos 100% param sempre aqui.
  const maxVal = 120;
  // O ponteiro, esse, continua a rodar para lá do fim quando o valor ultrapassa
  // os 120% (overshoot divertido); limitado a 200% para não dar a volta completa.
  const needlePct = Math.min(Math.max(value, 0), 200);
  const color = value >= 100 ? '#16A34A' : value >= 80 ? '#F59E0B' : '#DC2626';
  const cx = 60, cy = 60, r = 50;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const arcPoint = (pct: number) => { const ang = -180 + (pct / maxVal) * 180; return { x: cx + r * Math.cos(toRad(ang)), y: cy + r * Math.sin(toRad(ang)) }; };
  const describeArc = (s: number, e: number) => {
    const sp = arcPoint(s); const ep = arcPoint(e);
    const sweep = ((e - s) / maxVal) * 180;
    return `M ${sp.x} ${sp.y} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${ep.x} ${ep.y}`;
  };
  const needleAng = -180 + (needlePct / maxVal) * 180;
  const mark100Ang = -180 + (100 / maxVal) * 180;
  const mark100Inner = { x: cx + 43 * Math.cos(toRad(mark100Ang)), y: cy + 43 * Math.sin(toRad(mark100Ang)) };
  const mark100Outer = { x: cx + 57 * Math.cos(toRad(mark100Ang)), y: cy + 57 * Math.sin(toRad(mark100Ang)) };
  const zone80 = Math.min(80, maxVal);
  const zone100 = Math.min(100, maxVal);
  const retailClamped = retailPct != null ? Math.min(Math.max(retailPct, 0), maxVal) : null;
  const retailAng = retailClamped != null ? -180 + (retailClamped / maxVal) * 180 : null;
  const retailInner = retailAng != null ? { x: cx + 42 * Math.cos(toRad(retailAng)), y: cy + 42 * Math.sin(toRad(retailAng)) } : null;
  const retailOuter = retailAng != null ? { x: cx + 58 * Math.cos(toRad(retailAng)), y: cy + 58 * Math.sin(toRad(retailAng)) } : null;
  // Ponto da previsão sobre o arco, na cor da fonte "Previsão" (muted-foreground).
  const previsaoClamped = previsaoPct != null ? Math.min(Math.max(previsaoPct, 0), maxVal) : null;
  const previsaoPoint = previsaoClamped != null ? arcPoint(previsaoClamped) : null;
  return (
    <svg viewBox="0 0 120 96" className={size === 'lg' ? 'w-full max-w-[280px] h-auto' : 'w-28 h-auto'}>
      <path d={describeArc(0, maxVal)} fill="none" stroke="hsl(var(--border))" strokeWidth="8" strokeLinecap="round" />
      <path d={describeArc(0, zone80)} fill="none" stroke="#DC262640" strokeWidth="8" strokeLinecap="round" />
      {zone80 < zone100 && <path d={describeArc(zone80, zone100)} fill="none" stroke="#F59E0B40" strokeWidth="8" strokeLinecap="round" />}
      {maxVal > 100 && <path d={describeArc(zone100, maxVal)} fill="none" stroke="#16A34A40" strokeWidth="8" strokeLinecap="round" />}
      {maxVal > 100 && <line x1={mark100Inner.x} y1={mark100Inner.y} x2={mark100Outer.x} y2={mark100Outer.y} stroke="hsl(var(--foreground))" strokeWidth="1.5" opacity={0.5} />}
      {retailInner && retailOuter && <line x1={retailInner.x} y1={retailInner.y} x2={retailOuter.x} y2={retailOuter.y} stroke="#1C69D4" strokeWidth="2" strokeLinecap="round" />}
      {previsaoPoint && <circle cx={previsaoPoint.x} cy={previsaoPoint.y} r="4" fill="hsl(var(--muted-foreground))" stroke="hsl(var(--card))" strokeWidth="1.2" />}
      <line x1={cx} y1={cy} x2={cx + 40 * Math.cos(toRad(needleAng))} y2={cy + 40 * Math.sin(toRad(needleAng))} stroke={color} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="3" fill={color} />
      <text x={cx} y="52" textAnchor="middle" fontSize="11" fontWeight="bold" fill={color}>{value}%</text>
    </svg>
  );
}

function ClickableDonutCard({ title, count, total, color, isActive, onClick }: {
  title: string; count: number; total: number; color: string; isActive: boolean; onClick: () => void;
}) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  const pieData = [{ name: title, value: count }, { name: 'Outros', value: Math.max(0, total - count) }];
  return (
    <div className={`bg-card border rounded-lg p-2 cursor-pointer transition-all flex flex-col justify-center xl:flex-1 xl:min-h-0 ${isActive ? 'border-primary ring-1 ring-primary' : 'border-border'}`} onClick={onClick}>
      <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-0.5">{title}</h3>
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
