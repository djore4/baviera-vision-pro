import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { AppData, PeriodFilter, ControlRecord } from '@/types/data';
import { getDeliveryMonth } from '@/lib/viaturas';
import { supabase } from '@/integrations/supabase/client';
import { loadObjetivos } from '@/lib/objetivos';
import { fetchAll } from '@/lib/paginar';

interface DataContextValue {
  data: AppData | null;
  loading: boolean;
  error: string | null;
  /** Quando os dados foram lidos pela última vez com sucesso. */
  lastLoadedAt: Date | null;
  refresh: () => Promise<void>;
  filter: PeriodFilter;
  setFilter: React.Dispatch<React.SetStateAction<PeriodFilter>>;
  filteredControl: ControlRecord[];
  availablePeriods: { years: number[]; months: { year: number; month: number; label: string }[] };
}

const DataContext = createContext<DataContextValue | null>(null);

/** Linha da tabela control_records (tab "database"). */
interface DbControlRow {
  id: string;
  status: string | null; neg: string | null; mes1: string | null; resp: string | null;
  id_cliente: string | null; cliente: string | null; type: string | null;
  biz: string | null; enc: string | null;
  chas: string | null; mat: string | null; model: string | null; version: string | null;
  gar: string | null; qor: number | null; xev: number | null; bev: number | null; m: number | null;
  csc: number | null; ret: number | null; fin: string | null; week198: string | null;
  dmat: string | null; date298: string | null; dfat: string | null; obs: string | null;
  mat_pedida_em?: string | null;
}

const s = (v: string | null | undefined) => v ?? '';
const nz = (v: number | null | undefined) => (v == null ? 0 : Number(v));
const dt = (v: string | null | undefined) => (v ? new Date(v) : null);

/** Mapeia uma linha de control_records para o formato ControlRecord usado nos dashboards. */
function mapDbRow(r: DbControlRow): ControlRecord {
  return {
    id: r.id,
    status: s(r.status),
    neg: dt(r.neg),
    mes1: s(r.mes1),
    resp: s(r.resp),
    cliente: s(r.id_cliente ?? r.cliente),
    type: s(r.type),
    biz: s(r.biz),
    enc: s(r.enc),
    chas: s(r.chas),
    mat: s(r.mat),
    model: s(r.model),
    version: s(r.version),
    gar: s(r.gar),
    qor: nz(r.qor),
    xev: nz(r.xev),
    bev: nz(r.bev),
    mPerf: nz(r.m),
    csc: nz(r.csc),
    ret: nz(r.ret),
    fin: s(r.fin),
    week198: s(r.week198),
    dmat: dt(r.dmat),
    date298: dt(r.date298),
    dfat: dt(r.dfat),
    obs: s(r.obs),
    matPedidaEm: dt(r.mat_pedida_em),
  };
}

/** Carrega todos os registos de control (paginado: o servidor corta a 1000 linhas). Lança em caso de erro. */
async function loadControlFromDb(): Promise<ControlRecord[]> {
  const rows = await fetchAll<DbControlRow>((from, to) =>
    supabase.from('control_records').select('*').order('id').range(from, to) as unknown as PromiseLike<{ data: DbControlRow[] | null; error: { message: string } | null }>);
  return rows.map(mapDbRow);
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<Date | null>(null);
  const [filter, setFilter] = useState<PeriodFilter>(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    return { years: [year], quarters: [], months: [year * 100 + month] };
  });

  // Recarrega tudo do Supabase (control_records + tabelas de objetivos).
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [dbControl, dbObjetivos] = await Promise.all([
        loadControlFromDb(),
        loadObjetivos(),
      ]);

      const control = dbControl;
      const { objetivosTotal, objetivosResp } = dbObjetivos;

      if (control.length > 0 || objetivosTotal.length > 0 || objetivosResp.length > 0) {
        setData({
          control,
          objetivosTotal,
          objetivosResp,
          lastUpdated: new Date().toLocaleString('pt-PT'),
        });
      }
      setError(null);
      setLastLoadedAt(new Date());
    } catch (e) {
      // Mantém os últimos dados bons (se os há) e avisa: um ecrã vazio sem explicação
      // é indistinguível de "ainda não há dados".
      const motivo = e instanceof Error && e.message ? ` (${e.message})` : '';
      setError(`Não foi possível carregar os dados${motivo}. Os números que vês podem estar desatualizados.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const availablePeriods = React.useMemo(() => {
    if (!data) return { years: [], months: [] };
    const yearsSet = new Set<number>();
    data.control.forEach(r => {
      const dm = getDeliveryMonth(r);
      if (dm) {
        const [y] = dm.split('/').map(Number);
        if (y) yearsSet.add(y);
      }
      if (r.neg) yearsSet.add(r.neg.getFullYear());
    });
    const years = Array.from(yearsSet).sort();
    const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const months: { year: number; month: number; label: string }[] = [];
    years.forEach(y => {
      for (let m = 1; m <= 12; m++) {
        months.push({ year: y, month: m, label: `${monthNames[m - 1]} ${y}` });
      }
    });
    return { years, months };
  }, [data]);

  const filteredControl = React.useMemo(() => {
    if (!data) return [];
    if (filter.years.length === 0 && filter.months.length === 0) return data.control;

    return data.control.filter(r => {
      const dm = getDeliveryMonth(r);
      if (!dm) return false;
      const [y, m] = dm.split('/').map(Number);
      if (!y || !m) return false;

      if (filter.months.length > 0) {
        return filter.months.some(fm => {
          const fy = Math.floor(fm / 100);
          const fmo = fm % 100;
          return y === fy && m === fmo;
        });
      }
      if (filter.quarters.length > 0) {
        const q = Math.ceil(m / 3);
        return filter.years.includes(y) && filter.quarters.includes(q);
      }
      if (filter.years.length > 0) {
        return filter.years.includes(y);
      }
      return true;
    });
  }, [data, filter]);

  return (
    <DataContext.Provider value={{ data, loading, error, lastLoadedAt, refresh, filter, setFilter, filteredControl, availablePeriods }}>
      {children}
    </DataContext.Provider>
  );
}
export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
