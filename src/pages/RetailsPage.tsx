import { useMemo, useState, useCallback } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useData } from '@/contexts/DataContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { usePermissions } from '@/contexts/PermissionsContext';
import { PeriodFilter } from '@/components/PeriodFilter';
import { FiltrosToggle } from '@/components/FiltrosToggle';
import { RetomaFilter, FlagsFilter, GarantiaFilter, TipoFilter, StatusFilter } from '@/components/RetomaFilter';
import { ParkFilter } from '@/components/ExtraFilters';
import { isRetailType } from '@/lib/viaturas';
import { DetalheNegocios } from '@/components/wip/DetalheNegocios';
import { RealizacaoCard } from '@/components/wip/RealizacaoObjetivo';
import { calcRealizacao } from '@/lib/realizacao';
import { STATUS_COLORS, STATUS_LABELS } from '@/lib/estados-vn';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, LabelList,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import ImportarButton from '@/components/ImportarButton';

const COLORS = ['#1C69D4', '#16A34A', '#DC2626', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#6366F1'];
const FIN_COLORS: Record<string, string> = { PP: '#1C69D4', FS: '#16A34A', Fext: '#F59E0B', Fint: '#8B5CF6' };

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

  const realization = useMemo(
    () => data ? calcRealizacao(data.control, data.objetivosTotal, selectedMonthKeys) : calcRealizacao([], [], selectedMonthKeys),
    [data, selectedMonthKeys]);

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
              <RealizacaoCard realization={realization} />
            </div>
          </div>

          {isMobile && (
            <DetalheNegocios rows={filtered} openEditor={canEditRecords ? openEditor : undefined} toolbar={<ImportarButton />} />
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
            <DetalheNegocios rows={filtered} openEditor={canEditRecords ? openEditor : undefined} toolbar={<ImportarButton />} />
          )}
        </div>
      </div>
    </div>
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
