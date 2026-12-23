import { useMemo, useState, useCallback, type MouseEvent as ReactMouseEvent } from 'react';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { LeadCmeCell } from '@/components/LeadCmeCell';
import { useLeadsCme } from '@/hooks/useLeadsCme';
import { RowDeleteButton } from '@/components/RowDeleteButton';
import { toLocalIsoDay } from '@/lib/utils';
import { formatDate, isRetailType } from '@/lib/viaturas';
import { ArrowUpDown, ArrowUp, ArrowDown, Search, Download, Plus } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LabelList, AreaChart, Area,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import ImportarButton from '@/components/ImportarButton';
import { FiltrosToggle } from '@/components/FiltrosToggle';
import { encKey, estadoLead, type EstadoLead, type LeadsPorEnc } from '@/lib/leads-cme';
import { carteiraDia1, previsaoCarteira, type PontoCarteira, type PrevisaoCarteira } from '@/lib/negocio-vn';
import { TooltipPizza } from '@/components/charts/TooltipPizza';

const COR_GKL = '#1C69D4';
const COR_M = '#DC2626';
const COLORS = ['#1C69D4', '#16A34A', '#DC2626', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#6366F1'];
const FIN_COLORS: Record<string, string> = { PP: '#1C69D4', FS: '#16A34A', Fext: '#F59E0B', Fint: '#8B5CF6' };

type SortKey = 'resp' | 'neg' | 'mes1' | 'type' | 'model' | 'version' | 'cliente' | 'fin' | 'biz' | 'enc' | 'chas' | 'mat' | 'week198';
type SortDir = 'asc' | 'desc';

/** `emNegocio`: sub-tab Carteira do Negócio VN. Sai o método de pagamento e o "Novo negócio" e entra a % de BEV com
 *  lead CME aberta; a Tipologia junta GKL e M a QoR e BEV. */
export default function CarteiraPage({ emNegocio = false }: { emNegocio?: boolean }) {
  const { data } = useData();
  const leadsCme = useLeadsCme();
  const { openEditor, openNew, deleteRecord } = useRecordEditor();
  // Espelha a política RLS de control_records: escreve quem edita Dados ou Database.
  const { canEdit } = usePermissions();
  const canEditRecords = canEdit('dados') || canEdit('database');
  // Negócio novo entra já em Carteira e datado de hoje, para aparecer aqui e seguir o fluxo.
  const novoNegocio = () => {
    const h = new Date();
    openNew({ status: 'Carteira', type: 'VN', neg: toLocalIsoDay(new Date(h.getFullYear(), h.getMonth(), h.getDate())) });
  };
  const [selectedFin, setSelectedFin] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [selectedQor, setSelectedQor] = useState<boolean | null>(null);
  const [selectedBev, setSelectedBev] = useState<boolean | null>(null);
  const [selectedGkl, setSelectedGkl] = useState<boolean | null>(null);
  const [selectedM, setSelectedM] = useState<boolean | null>(null);
  const [selectedLead, setSelectedLead] = useState<EstadoLead | null>(null);
  const [selectedResps, setSelectedResps] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>('mes1');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [searchTerm, setSearchTerm] = useState('');

  const baseRecords = useMemo(() =>
    (data?.control ?? []).filter(r =>
      (r.status === 'Carteira' || r.status === 'Matricula') &&
      // VP não gera retail, por isso a fatura é o seu fecho: com DFAT sai da carteira.
      (isRetailType(r.type) || (r.type === 'VP' && !r.dfat))
    ), [data]);

  const filtered = useMemo(() => {
    let result = baseRecords;
    if (selectedResps.size > 0) result = result.filter(r => selectedResps.has(r.resp));
    if (selectedFin) result = result.filter(r => r.fin === selectedFin);
    if (selectedModel) result = result.filter(r => r.model === selectedModel);
    if (selectedQor !== null) result = result.filter(r => (r.qor === 1) === selectedQor);
    if (selectedBev !== null) result = result.filter(r => (r.bev === 1) === selectedBev);
    if (selectedGkl !== null) result = result.filter(r => (r.gkl === 1) === selectedGkl);
    if (selectedM !== null) result = result.filter(r => (r.mPerf === 1) === selectedM);
    return result;
  }, [baseRecords, selectedResps, selectedFin, selectedModel, selectedQor, selectedBev, selectedGkl, selectedM]);

  // Estado da lead CME de cada BEV (só no Negócio VN); o filtro por estado fica de fora do gráfico,
  // para o gráfico mostrar sempre a fotografia toda.
  const estadoDe = useCallback((r: (typeof baseRecords)[number]) => estadoLead(r, leadsCme?.get(encKey(r.enc)), new Date()), [leadsCme]);
  const filteredTabela = useMemo(
    () => (selectedLead ? filtered.filter(r => r.bev === 1 && estadoDe(r) === selectedLead) : filtered),
    [filtered, selectedLead, estadoDe]);

  const { respChartData, resps } = useMemo(() => {
    const respSet = new Set(baseRecords.map(r => r.resp).filter(Boolean));
    const allResps = Array.from(respSet).sort();
    const monthMap: Record<string, Record<string, number>> = {};
    filtered.forEach(r => {
      if (!r.mes1) return;
      if (!monthMap[r.mes1]) monthMap[r.mes1] = {};
      monthMap[r.mes1][r.resp] = (monthMap[r.mes1][r.resp] || 0) + 1;
    });
    const months = Object.keys(monthMap).sort();
    const chartData = months.map(m => {
      const total = Object.values(monthMap[m]).reduce((s, v) => s + v, 0);
      return { month: m, ...monthMap[m], _total: total };
    });
    return { respChartData: chartData, resps: allResps };
  }, [filtered, baseRecords]);

  const tipoChartData = useMemo(() => {
    const monthMap: Record<string, { month: string; QoR: number; BEV: number; GKL: number; M: number }> = {};
    filtered.forEach(r => {
      if (!r.mes1) return;
      if (!monthMap[r.mes1]) monthMap[r.mes1] = { month: r.mes1, QoR: 0, BEV: 0, GKL: 0, M: 0 };
      if (r.qor === 1) monthMap[r.mes1].QoR++;
      if (r.bev === 1) monthMap[r.mes1].BEV++;
      if (r.gkl === 1) monthMap[r.mes1].GKL++;
      if (r.mPerf === 1) monthMap[r.mes1].M++;
    });
    return Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month));
  }, [filtered]);

  const totalCarteira = filtered.length;

  // Carteira no dia 1 de cada mês (últimos 12 meses), reconstruída a partir dos registos atuais com os
  // mesmos filtros dos gráficos (menos o pagamento, que não muda a evolução), e a previsão para o dia 1
  // do mês seguinte. Só no Negócio VN.
  const evolucao = useMemo(() => {
    if (!emNegocio || !data) return null;
    const univ = data.control.filter(r => (isRetailType(r.type) || r.type === 'VP')
      && (selectedResps.size === 0 || selectedResps.has(r.resp))
      && (!selectedModel || r.model === selectedModel)
      && (selectedQor === null || (r.qor === 1) === selectedQor)
      && (selectedBev === null || (r.bev === 1) === selectedBev)
      && (selectedGkl === null || (r.gkl === 1) === selectedGkl)
      && (selectedM === null || (r.mPerf === 1) === selectedM));
    const hoje = new Date();
    return { pontos: carteiraDia1(univ, hoje, 12), previsao: previsaoCarteira(univ, hoje) };
  }, [emNegocio, data, selectedResps, selectedModel, selectedQor, selectedBev, selectedGkl, selectedM]);
  const qorCount = useMemo(() => filtered.filter(r => r.qor === 1).length, [filtered]);
  const bevCount = useMemo(() => filtered.filter(r => r.bev === 1).length, [filtered]);
  const gklCount = useMemo(() => filtered.filter(r => r.gkl === 1).length, [filtered]);
  const mCount = useMemo(() => filtered.filter(r => r.mPerf === 1).length, [filtered]);
  const bevEstados = useMemo(() => filtered.filter(r => r.bev === 1).map(estadoDe), [filtered, estadoDe]);

  const finData = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.forEach(r => { if (r.fin) map[r.fin] = (map[r.fin] || 0) + 1; });
    const totalWithFin = Object.values(map).reduce((s, v) => s + v, 0);
    const diff = filtered.length - totalWithFin;
    const entries = Object.entries(map).map(([name, value]) => ({ name, value, pct: Math.round((value / (filtered.length || 1)) * 100) })).sort((a, b) => b.value - a.value);
    if (diff > 0) entries.push({ name: 'N/A', value: diff, pct: Math.round((diff / (filtered.length || 1)) * 100) });
    return entries.map((e, i) => ({ ...e, fill: e.name === 'N/A' ? '#94A3B8' : (FIN_COLORS[e.name] || COLORS[i % COLORS.length]) }));
  }, [filtered]);

  const modelData = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.forEach(r => { if (r.model) map[r.model] = (map[r.model] || 0) + 1; });
    const total = filtered.length || 1;
    return Object.entries(map).map(([name, value]) => ({ name, value, pct: Math.round((value / total) * 100) })).sort((a, b) => b.value - a.value);
  }, [filtered]);

  const distData = useMemo(() =>
    resps.map((resp, i) => ({
      name: resp,
      value: respChartData.reduce((s, m) => s + ((m as any)[resp] || 0), 0),
      fill: COLORS[i % COLORS.length],
    })).filter(d => d.value > 0),
    [resps, respChartData]);

  const tableData = useMemo(() => {
    let rows = [...filteredTabela];
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      rows = rows.filter(r =>
        r.resp?.toLowerCase().includes(term) || r.type?.toLowerCase().includes(term) ||
        r.model?.toLowerCase().includes(term) || r.version?.toLowerCase().includes(term) ||
        r.cliente?.toLowerCase().includes(term) || r.fin?.toLowerCase().includes(term) ||
        r.biz?.toLowerCase().includes(term) || r.enc?.toLowerCase().includes(term) ||
        r.chas?.toLowerCase().includes(term) || r.mat?.toLowerCase().includes(term)
      );
    }
    rows.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'neg') cmp = (a.neg?.getTime() || 0) - (b.neg?.getTime() || 0);
      else cmp = ((a as any)[sortKey] || '').localeCompare((b as any)[sortKey] || '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [filteredTabela, sortKey, sortDir, searchTerm]);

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

  const handleLegendClick = useCallback((e: any, _: any, event: ReactMouseEvent) => {
    const key = e?.dataKey ?? e?.value;
    if (!key) return;
    handleRespClick(key, event?.ctrlKey || event?.metaKey);
  }, [handleRespClick]);

  const handleFinClick = useCallback((fin: string) => { toggle(setSelectedFin, fin, null as string | null); }, []);
  const handleModelClick = useCallback((name: string) => { toggle(setSelectedModel, name, null as string | null); }, []);
  const handleQorClick = useCallback(() => { setSelectedQor(prev => prev === true ? null : true); }, []);
  const handleBevClick = useCallback(() => { setSelectedBev(prev => prev === true ? null : true); }, []);
  const handleGklClick = useCallback(() => { setSelectedGkl(prev => prev === true ? null : true); }, []);
  const handleMClick = useCallback(() => { setSelectedM(prev => prev === true ? null : true); }, []);
  const handleLeadClick = useCallback((e: EstadoLead) => { setSelectedLead(prev => prev === e ? null : e); }, []);

  const exportCSV = useCallback(() => {
    const headers = ['RESP', 'D.Fecho', 'Mes1', 'Tipo', 'Modelo', 'Versão', 'Cliente', 'Fin', 'Bizagi', 'Encomenda', 'Chassis', 'Matrícula', '198'];
    const rows = tableData.map(r => [r.resp, formatDate(r.neg), r.mes1, r.type, r.model, r.version, r.cliente, r.fin, r.biz, r.enc, r.chas, r.mat, r.week198]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `carteira_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }, [tableData]);

  const tableColumns: [SortKey, string][] = [
    ['resp', 'RESP'], ['neg', 'D.Fecho'], ['mes1', 'Mes1'], ['type', 'Tipo'],
    ['model', 'Modelo'], ['version', 'Versão'], ['cliente', 'Cliente'], ['fin', 'Fin'],
    ['biz', 'Bizagi'], ['enc', 'Encomenda'], ['chas', 'Chassis'], ['mat', 'Matrícula'],
    ['week198', '198'],
  ];

  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const nFiltros = (selectedResps.size > 0 ? 1 : 0) + (selectedFin ? 1 : 0) + (selectedModel ? 1 : 0) + (selectedQor !== null ? 1 : 0) + (selectedBev !== null ? 1 : 0)
    + (selectedGkl !== null ? 1 : 0) + (selectedM !== null ? 1 : 0) + (selectedLead ? 1 : 0);
  const hasFilters = nFiltros > 0;

  const clearFilter = (type: string) => {
    if (type === 'resp') setSelectedResps(new Set());
    if (type === 'fin') setSelectedFin(null);
    if (type === 'model') setSelectedModel(null);
    if (type === 'qor') setSelectedQor(null);
    if (type === 'bev') setSelectedBev(null);
    if (type === 'gkl') setSelectedGkl(null);
    if (type === 'm') setSelectedM(null);
    if (type === 'lead') setSelectedLead(null);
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

  const CHART_HEIGHT = 240;

  return (
    <div className="space-y-3 animate-fade-in">

      {/* No Negócio VN não há botão "Filtros": os filtros escolhem-se nos gráficos e aparecem logo aqui. */}
      {!emNegocio && <FiltrosToggle open={filtrosAbertos} onToggle={() => setFiltrosAbertos(o => !o)} count={nFiltros} />}

      {/* Filtros ativos (escolhidos nos gráficos); escondidos por omissão */}
      {(filtrosAbertos || emNegocio) && hasFilters && (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="flex items-center gap-2 flex-wrap pb-1">
            <span className="text-[10px] text-muted-foreground font-medium">Filtros ativos:</span>
            {selectedResps.size > 0 && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('resp')}>{Array.from(selectedResps).join(', ')} x</Badge>}
            {selectedFin && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('fin')}>{selectedFin} x</Badge>}
            {selectedModel && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('model')}>{selectedModel} x</Badge>}
            {selectedQor !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('qor')}>QoR x</Badge>}
            {selectedBev !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('bev')}>BEV x</Badge>}
            {selectedGkl !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('gkl')}>GKL x</Badge>}
            {selectedM !== null && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('m')}>M x</Badge>}
            {selectedLead && <Badge variant="secondary" className="text-[10px] cursor-pointer" onClick={() => clearFilter('lead')}>Lead CME: {LEAD_SEG.find(l => l.e === selectedLead)?.label} x</Badge>}
          </div>
        </div>
      )}

      {evolucao && <EvolucaoCarteira {...evolucao} />}

      {/* Row 1 — Carteira/Tipologia | Método/Distribuição */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">

        {/* Coluna esquerda: dita a altura da linha */}
        <div className="space-y-2">
          <div className="bg-card border border-border rounded-lg p-2">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Carteira por Responsável</h3>
              <span className="text-sm font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">{totalCarteira}</span>
            </div>
            <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
              <BarChart data={respChartData} barSize={64} barCategoryGap="20%">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip cursor={false} contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                <Legend wrapperStyle={{ fontSize: 10, cursor: 'pointer' }} onClick={handleLegendClick}
                  formatter={(value: string) => (
                    <span style={{ opacity: selectedResps.size > 0 && !selectedResps.has(value) ? 0.3 : 1, fontWeight: selectedResps.has(value) ? 'bold' : 'normal', transition: 'opacity 0.2s' }}>{value}</span>
                  )} />
                {resps.map((resp, i) => (
                  <Bar key={resp} dataKey={resp} stackId="a" fill={COLORS[i % COLORS.length]} cursor="pointer"
                    opacity={selectedResps.size > 0 && !selectedResps.has(resp) ? 0.2 : 1}
                    onClick={(_, __, event: any) => handleRespClick(resp, event?.ctrlKey || event?.metaKey)}>
                    <LabelList dataKey={resp} position="inside" fontSize={8} fill="white" formatter={(v: number) => v > 0 ? v : ''} />
                    {i === resps.length - 1 && (
                      <LabelList dataKey="_total" position="top" fontSize={9} fontWeight="bold" fill="hsl(var(--foreground))" formatter={(v: number) => v > 0 ? v : ''} />
                    )}
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="bg-card border border-border rounded-lg p-2">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Tipologia</h3>
              <div className="flex gap-2 text-[10px]">
                <span className="font-semibold" style={{ color: '#F59E0B' }}>{qorCount} QoR</span>
                <span className="font-semibold" style={{ color: '#16A34A' }}>{bevCount} BEV</span>
                {emNegocio && <span className="font-semibold" style={{ color: COR_GKL }}>{gklCount} GKL</span>}
                {emNegocio && <span className="font-semibold" style={{ color: COR_M }}>{mCount} M</span>}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
              <BarChart data={tipoChartData} barSize={64} barCategoryGap="20%">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tick={{ fontSize: 9 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                <Legend wrapperStyle={{ fontSize: 10, cursor: 'pointer' }}
                  onClick={(e: any) => {
                    if (e?.dataKey === 'QoR' || e?.value === 'QoR') handleQorClick();
                    if (e?.dataKey === 'BEV' || e?.value === 'BEV') handleBevClick();
                    if (e?.dataKey === 'GKL' || e?.value === 'GKL') handleGklClick();
                    if (e?.dataKey === 'M' || e?.value === 'M') handleMClick();
                  }}
                  formatter={(value: string) => {
                    const sel: Record<string, boolean | null> = { QoR: selectedQor, BEV: selectedBev, GKL: selectedGkl, M: selectedM };
                    const algum = Object.values(sel).some(v => v !== null);
                    return (
                      <span style={{ opacity: algum && sel[value] === null ? 0.3 : 1, fontWeight: sel[value] !== null ? 'bold' : 'normal' }}>{value}</span>
                    );
                  }} />
                <Bar dataKey="QoR" fill="#F59E0B" stackId="a" cursor="pointer" onClick={handleQorClick} opacity={selectedQor === false ? 0.2 : 1}>
                  <LabelList dataKey="QoR" position="inside" fontSize={8} fill="white" formatter={(v: number) => v > 0 ? v : ''} />
                </Bar>
                <Bar dataKey="BEV" fill="#16A34A" stackId="a" cursor="pointer" onClick={handleBevClick} opacity={selectedBev === false ? 0.2 : 1}>
                  <LabelList dataKey="BEV" position="inside" fontSize={8} fill="white" formatter={(v: number) => v > 0 ? v : ''} />
                </Bar>
                {emNegocio && (
                  <Bar dataKey="GKL" fill={COR_GKL} stackId="a" cursor="pointer" onClick={handleGklClick}>
                    <LabelList dataKey="GKL" position="inside" fontSize={8} fill="white" formatter={(v: number) => v > 0 ? v : ''} />
                  </Bar>
                )}
                {emNegocio && (
                  <Bar dataKey="M" fill={COR_M} stackId="a" cursor="pointer" onClick={handleMClick}>
                    <LabelList dataKey="M" position="inside" fontSize={8} fill="white" formatter={(v: number) => v > 0 ? v : ''} />
                  </Bar>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Coluna direita — flex-col para preencher a altura e alinhar com a esquerda (sem espaços vazios) */}
        {/* No desktop a coluna direita fica com a altura exata da esquerda: os cartões encaixam ao lado,
         *  sem sobrar nem faltar espaço (a Distribuição ocupa o que resta). */}
        <div className="lg:relative">
        <div className="flex flex-col gap-2 lg:absolute lg:inset-0">
          {/* Mix Modelos + Método de Pagamento lado a lado */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="bg-card border border-border rounded-lg p-2">
            <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-1">Mix Modelos</h3>
            <div className="overflow-y-auto pr-1" style={{ maxHeight: CHART_HEIGHT }}>
              <HorizontalBarList data={modelData} selected={selectedModel} onClick={handleModelClick} />
            </div>
          </div>

          {emNegocio ? (
            <LeadCmeCard estados={bevEstados} leads={leadsCme} selected={selectedLead} onClick={handleLeadClick} />
          ) : (
          <div className="bg-card border border-border rounded-lg p-2">
            <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-1">Método de Pagamento</h3>
            <div className="flex items-center gap-2">
              <ResponsiveContainer width="50%" height={Math.max(120, finData.length * 28 + 20)}>
                <PieChart>
                  <Tooltip content={<TooltipPizza total={filtered.length || 1} />} />
                  <Pie data={finData} dataKey="value" nameKey="name" outerRadius={50} stroke="hsl(var(--background))" strokeWidth={1.5}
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
          )}
          </div>

          <div className="bg-card border border-border rounded-lg p-2 flex-1 flex flex-col min-h-0">
            <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-1">Distribuição Carteira</h3>
            {/* Altura explícita fora do desktop: com só min-height, o height 100% do gráfico resolvia
             *  para 0 e a pizza não aparecia no mobile. No desktop estica com flex-1 (coluna absoluta). */}
            <div className="h-[320px] lg:h-auto lg:flex-1 lg:min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip content={<TooltipPizza total={totalCarteira || 1} />} />
                <Pie data={distData} dataKey="value" nameKey="name" outerRadius="65%" innerRadius="35%"
                  cursor="pointer" onClick={(entry: any) => entry?.name && handleRespClick(entry.name)}
                  label={({ name, percent }) => `${name} ${Math.round(percent * 100)}%`} labelLine>
                  {distData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} opacity={selectedResps.size > 0 && !selectedResps.has(entry.name) ? 0.2 : 1} />
                  ))}
                </Pie>
                <Legend wrapperStyle={{ fontSize: 10 }}
                  formatter={(value) => {
                    const d = distData.find(d => d.name === value);
                    const pct = d ? Math.round((d.value / (totalCarteira || 1)) * 100) : 0;
                    return `${value} — ${d?.value ?? 0} (${pct}%)`;
                  }} />
              </PieChart>
            </ResponsiveContainer>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Tabela */}
      <div className="bg-card border border-border rounded-lg">
        <div className="px-2 py-1.5 border-b border-border flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Carteira ({tableData.length})</h3>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
              <Input placeholder="Pesquisar..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="h-7 pl-7 text-[11px]" />
            </div>
            <ImportarButton />
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={exportCSV}>
              <Download className="h-3 w-3" />CSV
            </Button>
            {canEditRecords && !emNegocio && (
              <Button size="sm" className="h-7 gap-1 text-[11px]" onClick={novoNegocio}>
                <Plus className="h-3 w-3" />Novo negócio
              </Button>
            )}
          </div>
        </div>
        <div className="overflow-auto max-h-[35vh]">
          <table className="w-full caption-bottom text-sm">
            <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_hsl(var(--border))]">
              <tr className="text-[10px]">
                {tableColumns.map(([key, label]) => (
                  <th key={key} className="h-9 px-3 text-left align-middle font-medium text-muted-foreground cursor-pointer select-none hover:text-foreground whitespace-nowrap bg-card" onClick={() => toggleSort(key)}>
                    <span className="inline-flex items-center">{label}<SortIcon col={key} /></span>
                  </th>
                ))}
                <th className="h-9 px-3 text-left align-middle font-medium text-muted-foreground whitespace-nowrap bg-card" title="Lead CME (wallbox BMW): só BEV">Lead CME</th>
                {canEditRecords && <th className="h-9 w-8 bg-card" aria-label="Ações" />}
              </tr>
            </thead>
            <tbody>
              {tableData.map((r, i) => (
                <tr key={i} onClick={() => canEditRecords && r.id && openEditor(r.id)} title={canEditRecords ? 'Clicar para editar' : undefined}
                  className={`text-[11px] border-b border-border transition-colors hover:bg-muted/50${canEditRecords ? ' cursor-pointer' : ''}`}>
                  <td className="px-3 py-1 font-medium whitespace-nowrap">{r.resp}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{formatDate(r.neg)}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.mes1}</td>
                  <td className="px-3 py-1">{r.type}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.model}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.version}</td>
                  <td className="px-3 py-1 max-w-[120px] truncate">{r.cliente}</td>
                  <td className="px-3 py-1">{r.fin}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.biz}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.enc}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.chas}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{r.mat}</td>
                  <td className="px-3 py-1">{r.week198}</td>
                  <td className="px-3 py-1 whitespace-nowrap"><LeadCmeCell record={r} leads={leadsCme} /></td>
                  {canEditRecords && <td className="px-2 py-1 text-right">{r.id && <RowDeleteButton onDelete={() => deleteRecord(r.id!)} />}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* Segmentos da lead CME dos BEV em carteira: aberta e, por abrir, do mais ao menos urgente. */
const LEAD_SEG: { e: EstadoLead; label: string; cor: string }[] = [
  { e: 'aberta', label: 'Aberta', cor: '#16A34A' },
  { e: 'atrasada', label: 'Atrasada', cor: '#DC2626' },
  { e: 'abrir', label: 'Abrir agora', cor: '#F59E0B' },
  { e: 'aguarda', label: 'Ainda cedo', cor: '#0EA5E9' },
  { e: 'sem-previsao', label: 'Sem previsão', cor: '#94A3B8' },
];

/** % de BEV em carteira com lead CME aberta (imagem macro); clicar num estado filtra a tabela. */
function LeadCmeCard({ estados, leads, selected, onClick }: {
  estados: EstadoLead[]; leads: LeadsPorEnc | null; selected: EstadoLead | null; onClick: (e: EstadoLead) => void;
}) {
  const total = estados.length;
  const n = (e: EstadoLead) => estados.filter(x => x === e).length;
  const abertas = n('aberta');
  const pct = total ? Math.round((abertas / total) * 100) : 0;
  const dados = LEAD_SEG.map(s => ({ ...s, value: n(s.e) })).filter(s => s.value > 0);
  const dim = (e: EstadoLead) => !!selected && selected !== e;
  return (
    <div className="bg-card border border-border rounded-lg p-2">
      <h3 className="text-[11px] font-semibold text-muted-foreground uppercase mb-1">Resumo Leads CME</h3>
      {leads === null ? (
        <p className="py-6 text-center text-[11px] text-muted-foreground">A carregar as leads CME…</p>
      ) : total === 0 ? (
        <p className="py-6 text-center text-[11px] text-muted-foreground">Sem BEV na carteira (com os filtros escolhidos).</p>
      ) : (
        <div className="flex items-center gap-2">
          <div className="relative w-1/2" style={{ height: 120 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip content={<TooltipPizza total={total} />} />
                <Pie data={dados} dataKey="value" nameKey="label" innerRadius="60%" outerRadius="88%" stroke="hsl(var(--background))" strokeWidth={1.5}
                  cursor="pointer" onClick={(d: { e?: EstadoLead }) => d?.e && onClick(d.e)}>
                  {dados.map(d => <Cell key={d.e} fill={d.cor} opacity={dim(d.e) ? 0.3 : 1} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-extrabold leading-none tabular-nums" style={{ color: pct >= 80 ? '#16A34A' : pct >= 50 ? '#F59E0B' : '#DC2626' }}>{pct}%</span>
              <span className="text-[9px] text-muted-foreground">abertas</span>
            </div>
          </div>
          <div className="space-y-1 flex-1">
            {LEAD_SEG.map(s => {
              const v = n(s.e);
              if (v === 0) return null;
              return (
                <button key={s.e} type="button" onClick={() => onClick(s.e)} aria-pressed={selected === s.e}
                  className="flex w-full items-center gap-2 rounded px-0.5 hover:bg-muted/60" style={{ opacity: dim(s.e) ? 0.3 : 1 }}>
                  <span className="w-2 h-2 rounded-sm flex-shrink-0" style={{ backgroundColor: s.cor }} />
                  <span className={`text-[10px] flex-1 text-left ${selected === s.e ? 'font-bold' : 'font-medium'}`}>{s.label}</span>
                  <span className="text-[10px] font-semibold w-6 text-right tabular-nums">{v}</span>
                </button>
              );
            })}
            <div className="border-t border-border pt-1 mt-1 flex items-center justify-between px-0.5">
              <span className="text-[10px] font-semibold">BEV em carteira</span>
              <span className="text-[10px] font-bold tabular-nums">{abertas}/{total}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const mesAnterior = (k: string) => { const [y, m] = k.split('/').map(Number); return m === 1 ? `${y - 1}/12` : `${y}/${String(m - 1).padStart(2, '0')}`; };
const rotuloDia1 = (k: string) => { const [y, m] = k.split('/'); return `1 ${MESES_CURTOS[Number(m) - 1]} ${y.slice(2)}`; };

/** Ponto da previsão: um halo a pulsar por trás do ponto (parado com prefers-reduced-motion). */
function PontoPrevisao({ cx, cy }: { cx?: number; cy?: number }) {
  if (cx == null || cy == null) return null;
  return (
    <g data-testid="ponto-previsao">
      <circle cx={cx} cy={cy} r={11} fill="#F59E0B" fillOpacity={0.5} className="animate-ping motion-reduce:animate-none"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
      <circle cx={cx} cy={cy} r={5} fill="#F59E0B" stroke="#fff" strokeWidth={1.5} className="animate-pulse motion-reduce:animate-none" />
    </g>
  );
}

/** Tooltip da evolução; no ponto da previsão mostra as contas. */
function TooltipEvolucao({ active, label, payload, previsao }: {
  active?: boolean; label?: string; payload?: { payload?: { valor?: number } }[]; previsao: PrevisaoCarteira;
}) {
  if (!active || !payload?.length) return null;
  const ePrevisao = label === rotuloDia1(previsao.mes);
  const linhas: [string, string][] = [
    [`Carteira a ${rotuloDia1(mesAnterior(previsao.mes))}`, `${previsao.inicio}`],
    ['Negócios fechados até hoje', `+${previsao.entradas}`],
    ['Já entregues este mês', `−${previsao.entregas}`],
    [`Por entregar este mês${previsao.atrasados > 0 ? ` (${previsao.atrasados} em atraso)` : ''}`, `−${previsao.porEntregar}`],
    ['Novos até ao fim do mês (estimativa)', `+${previsao.novos}`],
  ];
  return (
    <div className="rounded border border-border bg-card p-2 text-[11px] shadow-sm">
      <p className="font-semibold">{label}{ePrevisao && ' (previsão)'}</p>
      {ePrevisao ? (
        <>
          {linhas.map(([t, v]) => (
            <p key={t} className="flex justify-between gap-4"><span className="text-muted-foreground">{t}</span><span className="tabular-nums">{v}</span></p>
          ))}
          <p className="mt-1 flex justify-between gap-4 border-t border-border pt-1 font-bold"><span>Previsão</span><span className="tabular-nums">{previsao.valor}</span></p>
          <p className="mt-1 text-[10px] text-muted-foreground">Novos: ritmo dos últimos 3 meses, só os que ficam em carteira.</p>
        </>
      ) : <p>Em carteira: <b className="tabular-nums">{payload[0].payload?.valor}</b></p>}
    </div>
  );
}

/** Carteira no dia 1 de cada mês, com a previsão para o dia 1 do mês seguinte a tracejado. */
function EvolucaoCarteira({ pontos, previsao }: { pontos: PontoCarteira[]; previsao: PrevisaoCarteira }) {
  if (pontos.length === 0) return null;
  const ultimo = pontos[pontos.length - 1];
  const anterior = pontos.length > 1 ? pontos[pontos.length - 2] : null;
  const delta = anterior ? ultimo.valor - anterior.valor : 0;
  const primeiro = pontos[0];
  const deltaAno = ultimo.valor - primeiro.valor;
  const sinal = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  const cor = (n: number) => (n > 0 ? '#16A34A' : n < 0 ? '#DC2626' : undefined);
  // O tracejado parte do último valor real até ao ponto da previsão.
  const dados: { rotulo: string; valor?: number; previsto?: number }[] = [
    ...pontos.map(p => ({ rotulo: rotuloDia1(p.mes), valor: p.valor, previsto: p === ultimo ? p.valor : undefined })),
    { rotulo: rotuloDia1(previsao.mes), previsto: previsao.valor },
  ];
  const iPrevisao = dados.length - 1;
  return (
    <div className="bg-card border border-border rounded-lg p-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-1">
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase">Evolução da Carteira (últimos 12 meses)</h3>
        <div className="flex gap-3 text-[10px]">
          <span><b className="tabular-nums">{ultimo.valor}</b> a {rotuloDia1(ultimo.mes)}</span>
          {anterior && <span className="font-semibold tabular-nums" style={{ color: cor(delta) }}>{sinal(delta)} vs mês anterior</span>}
          <span className="font-semibold tabular-nums" style={{ color: cor(deltaAno) }}>{sinal(deltaAno)} desde {rotuloDia1(primeiro.mes)}</span>
          <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">Previsão a {rotuloDia1(previsao.mes)}: {previsao.valor}</span>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={170}>
        <AreaChart data={dados} margin={{ top: 22, right: 24, bottom: 0, left: -16 }}>
          <defs>
            <linearGradient id="evolucao-carteira" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1C69D4" stopOpacity={0.5} />
              <stop offset="100%" stopColor="#1C69D4" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis dataKey="rotulo" tick={{ fontSize: 9 }} interval={0} />
          <YAxis tick={{ fontSize: 10 }} allowDecimals={false} domain={['auto', 'auto']} />
          <Tooltip content={<TooltipEvolucao previsao={previsao} />} />
          <Area type="monotone" dataKey="valor" name="Em carteira" stroke="#1C69D4" strokeWidth={3.5}
            fill="url(#evolucao-carteira)" fillOpacity={1} dot={{ r: 4, fill: '#fff', fillOpacity: 1 }} activeDot={{ r: 6 }} isAnimationActive={false}>
            <LabelList dataKey="valor" position="top" fontSize={9} fontWeight="bold" fill="hsl(var(--foreground))" />
          </Area>
          <Area type="linear" dataKey="previsto" name="Previsão" stroke="#F59E0B" strokeWidth={2.5} strokeDasharray="5 4" fill="none"
            activeDot={false} isAnimationActive={false}
            dot={({ key, index, cx, cy }) => (index === iPrevisao ? <PontoPrevisao key={key} cx={cx} cy={cy} /> : <g key={key} />)}>
            <LabelList dataKey="previsto"
              content={({ x, y, value, index }) => (index === iPrevisao
                ? <text x={Number(x)} y={Number(y) - 14} textAnchor="middle" fontSize={9} fontWeight="bold" fill="hsl(var(--foreground))">{value}</text>
                : null)} />
          </Area>
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
