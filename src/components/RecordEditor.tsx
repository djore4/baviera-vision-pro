import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { chassisKey } from '@/lib/lead-time-entrega';
import { encKey, gravarLeadCme, limparLeadCme } from '@/lib/leads-cme';
import { X, Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { vendedorInitials } from '@/lib/team';
import { modelOptions, versionOptions } from '@/lib/vehicle-options';
import { FUNIL_ESTADOS, negocioMeu, useMinhasIniciais } from '@/lib/funil-escopo';
import { fetchDemoVehicles, demoLabel, demoToRecordPatch, type DemoVehicle } from '@/lib/demo-vehicles';

/* ── Form shape (colunas de control_records) ── */
export interface RecordForm {
  status: string; neg: string | null; mes1: string; resp: string; id_cliente: string;
  type: string; biz: string;
  enc: string; chas: string; mat: string; model: string; version: string; gar: string;
  qor: number; xev: number; bev: number; m: number; mpa: number; gkl: number; ret: number;
  csc: number;
  fin: string; week198: string; dmat: string | null; date298: string | null; dfat: string | null; obs: string;
}

const EMPTY: RecordForm = {
  status: '', neg: '', mes1: '', resp: '', id_cliente: '',
  type: '', biz: '', enc: '', chas: '', mat: '',
  model: '', version: '', gar: '', qor: 0, xev: 0, bev: 0, m: 0, mpa: 0, gkl: 0, ret: 0,
  csc: 0, fin: '', week198: '', dmat: '', date298: '', dfat: '', obs: '',
};

const STATUS_OPTS = ['Frio','Morno','Quente','Carteira','Matricula','Retail','Adiado','Perdido'];
const TYPE_OPTS   = ['VN','VD','RMK','VP'];
const GAR_OPTS    = ['GAR','nGAR'];
const FIN_OPTS    = ['PP','FS','Fint','Fext'];
const CLASS_FLAGS  = ['qor','xev','bev','m','mpa','gkl','csc','ret'] as const;
const CLASS_LABELS: Record<string, string> = { qor:'QoR', xev:'xEV', bev:'BEV', m:'M', mpa:'MPA', gkl:'GKL', csc:'CSC', ret:'Retoma' };
const MONTHS_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

/** Data de hoje (dia local) em AAAA-MM-DD, para os campos de data. */
export function hojeIso(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const MUDOU = 'o negócio já não está no funil ou não é teu. Atualiza a página.';

/** Evento global emitido após criar/editar/eliminar um registo. */
export const RECORDS_CHANGED_EVENT = 'control-records-changed';

/* ── Month picker (mês e ano independentemente opcionais) ── */
export function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const now = new Date();
  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i);
  let curYear = '', curMonth = '';
  if (value) {
    if (value.includes('/')) { const [y, m] = value.split('/'); curYear = y; curMonth = m; }
    else if (value.length === 4) { curYear = value; }
    else { curMonth = value.padStart(2, '0'); }
  }
  function emit(m: string, y: string) {
    if (y && m) onChange(`${y}/${m}`);
    else if (y) onChange(y);
    else if (m) onChange(m);
    else onChange('');
  }
  return (
    <div className="flex gap-2">
      <select value={curMonth} onChange={e => emit(e.target.value, curYear)}
        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-background border border-border rounded focus:outline-none focus:ring-1 focus:ring-primary">
        <option value="">— sem mês —</option>
        {MONTHS_PT.map((m, i) => <option key={i + 1} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
      </select>
      <select value={curYear} onChange={e => emit(curMonth, e.target.value)}
        className="w-28 px-2.5 py-1.5 text-xs bg-background border border-border rounded focus:outline-none focus:ring-1 focus:ring-primary">
        <option value="">— sem ano —</option>
        {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
      </select>
    </div>
  );
}

/* ── Campos do formulário (nível do módulo, com contexto) ──────────────────────
 * Têm de ficar fora do componente do editor: definidos lá dentro eram recriados a
 * cada tecla e o input perdia o foco ao primeiro carácter escrito. */
const FIELD_CLS = 'w-full px-2.5 py-1.5 text-xs bg-background border border-border rounded focus:outline-none focus:ring-1 focus:ring-primary';
const LABEL_CLS = 'block text-[10px] font-medium text-muted-foreground mb-1';

const FormCtx = createContext<{ form: RecordForm; setField: <K extends keyof RecordForm>(key: K, val: RecordForm[K]) => void } | null>(null);
function useForm() {
  const ctx = useContext(FormCtx);
  if (!ctx) throw new Error('Campo fora do formulário');
  return ctx;
}

function SelectField({ k, label, opts }: { k: keyof RecordForm; label: string; opts: string[] }) {
  const { form, setField } = useForm();
  return (
    <div>
      <label className={LABEL_CLS}>{label}</label>
      <select value={String(form[k] ?? '')} onChange={e => setField(k, e.target.value as RecordForm[typeof k])} className={FIELD_CLS}>
        <option value="">— seleccionar —</option>
        {opts.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

function TextField({ k, label, type = 'text' }: { k: keyof RecordForm; label: string; type?: string }) {
  const { form, setField } = useForm();
  return (
    <div>
      <label className={LABEL_CLS}>{label}</label>
      <input type={type} value={String(form[k] ?? '')} onChange={e => setField(k, e.target.value as RecordForm[typeof k])} className={FIELD_CLS} />
    </div>
  );
}

/* ── Lista de valores existentes (evita erros de digitação) + "Outro…" para escrever ── */
const OUTRO = '__outro__';
export function ChoiceOrTypeField({ label, inputLabel, value, options, onChange, placeholder, maxLength, normalize }: {
  label: string; inputLabel: string; value: string; options: string[]; onChange: (v: string) => void;
  placeholder?: string; maxLength?: number; normalize?: (v: string) => string;
}) {
  const [typing, setTyping] = useState(false);
  return (
    <div>
      <label className={LABEL_CLS}>{label}</label>
      <select
        aria-label={label}
        value={typing ? OUTRO : value}
        onChange={e => {
          if (e.target.value === OUTRO) { setTyping(true); onChange(''); }
          else { setTyping(false); onChange(e.target.value); }
        }}
        className={FIELD_CLS}
      >
        <option value="">— seleccionar —</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
        <option value={OUTRO}>Outro… (escrever)</option>
      </select>
      {typing && (
        <input
          aria-label={inputLabel}
          autoFocus
          maxLength={maxLength}
          value={value}
          onChange={e => onChange(normalize ? normalize(e.target.value) : e.target.value)}
          placeholder={placeholder}
          className={`${FIELD_CLS} mt-1.5`}
        />
      )}
    </div>
  );
}

/* RESP: iniciais em maiúsculas, sem espaços. */
export function ResponsavelField({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <ChoiceOrTypeField
      label="RESP — Vendedor" inputLabel="Iniciais do vendedor" placeholder="Iniciais" maxLength={6}
      value={value} options={options} onChange={onChange}
      normalize={v => v.toUpperCase().replace(/\s+/g, '')}
    />
  );
}

/* ── Context ── */
interface RecordEditorValue {
  openEditor: (id: string) => void;
  /** `preset` pré-preenche campos do novo registo (ex.: estado e data de negócio). */
  openNew: (preset?: Partial<RecordForm>, onCreated?: () => void) => void;
  /** Elimina um registo (usado pelos botões de eliminar das tabelas). Devolve se correu bem. */
  deleteRecord: (id: string) => Promise<boolean>;
}
const RecordEditorContext = createContext<RecordEditorValue | null>(null);

export function useRecordEditor() {
  const ctx = useContext(RecordEditorContext);
  if (!ctx) throw new Error('useRecordEditor must be used within RecordEditorProvider');
  return ctx;
}

export function RecordEditorProvider({ children }: { children: React.ReactNode }) {
  const { refresh, data } = useData();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<RecordForm>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [loadingRow, setLoadingRow] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Entrada em parque (lead time de entrega): só o administrador a vê e corrige.
  const { isAdmin, canEdit } = usePermissions();
  const podeLeadCme = canEdit('leads-cme');
  // Vendedor que só edita o Funil: escreve apenas negócios seus (RESP = as suas iniciais) e do funil
  // (Frio/Morno/Quente). Espelha a RLS de control_records (migração funil_vendedor_escrita).
  const soOsSeus = !(canEdit('dados') || canEdit('database')) && canEdit('funil');
  const minhas = useMinhasIniciais(soOsSeus);
  // Estado e responsável como estão gravados: o vendedor só escreve num negócio seu que ainda esteja no
  // funil. Em Carteira (ou de um colega) a ficha abre só para consulta.
  const [gravado, setGravado] = useState<{ status: string; resp: string } | null>(null);
  const soConsulta = soOsSeus && !!editId
    && !(gravado && (FUNIL_ESTADOS as readonly string[]).includes(gravado.status) && negocioMeu(gravado.resp, minhas));
  const [entradaParque, setEntradaParque] = useState('');
  const [entradaOriginal, setEntradaOriginal] = useState('');
  // Lead CME (wallbox BMW) do BEV: data de abertura, guardada na tabela leads_cme (por ENC).
  const [leadCme, setLeadCme] = useState('');
  const [leadCmeOriginal, setLeadCmeOriginal] = useState('');
  const [leadCmeEnc, setLeadCmeEnc] = useState('');
  // Viaturas demo para pré-preencher um VD (carregam-se na primeira vez que o tipo é VD).
  const [demos, setDemos] = useState<DemoVehicle[] | null>(null);
  const [demosError, setDemosError] = useState<string | null>(null);
  const [demoChassis, setDemoChassis] = useState('');

  // Chamado uma vez, só quando o negócio novo chega a ser gravado (nunca se o editor for fechado sem gravar).
  const onCreatedRef = useRef<(() => void) | undefined>(undefined);

  const openNew = useCallback((preset?: Partial<RecordForm>, onCreated?: () => void) => {
    onCreatedRef.current = onCreated;
    setForm({ ...EMPTY, ...preset }); setEditId(null); setConfirmDelete(false); setDemoChassis(''); setOpen(true);
  }, []);

  useEffect(() => {
    if (!open || form.type !== 'VD' || demos !== null) return;
    let alive = true;
    fetchDemoVehicles()
      .then(v => { if (alive) { setDemos(v); setDemosError(null); } })
      .catch(e => { if (alive) setDemosError(e instanceof Error ? e.message : 'Erro ao carregar demos'); });
    return () => { alive = false; };
  }, [open, form.type, demos]);

  // Chassis já associados a um negócio, para avisar na lista de demos.
  const demoEmUso = new Set((data?.control ?? []).filter(r => r.id !== editId && r.chas).map(r => r.chas.trim().toUpperCase()));

  const escolherDemo = (chassis: string) => {
    setDemoChassis(chassis);
    const v = demos?.find(d => d.chassis === chassis);
    if (v) setForm(f => ({ ...f, ...demoToRecordPatch(v) }));
  };

  const openEditor = useCallback(async (id: string) => {
    onCreatedRef.current = undefined;
    setGravado(null); setEditId(id); setForm(EMPTY); setConfirmDelete(false); setDemoChassis(''); setOpen(true); setLoadingRow(true);
    setEntradaParque(''); setEntradaOriginal(''); setLeadCme(''); setLeadCmeOriginal(''); setLeadCmeEnc('');
    const { data } = await supabase.from('control_records').select('*').eq('id', id).single();
    if (data) {
      const row = data as Record<string, unknown>;
      const next = { ...EMPTY } as Record<string, unknown>;
      for (const k of Object.keys(EMPTY)) {
        if (row[k] !== undefined && row[k] !== null) next[k] = row[k];
      }
      setForm(next as unknown as RecordForm);
      setGravado({ status: String(row.status ?? ''), resp: String(row.resp ?? '') });
      const ek = encKey(row.enc as string | null);
      if (ek) {
        const { data: lc } = await supabase.from('leads_cme').select('aberta_em').eq('enc', ek).maybeSingle();
        const v = (lc as { aberta_em?: string } | null)?.aberta_em ?? '';
        setLeadCme(v); setLeadCmeOriginal(v); setLeadCmeEnc(ek);
      }
      const k = chassisKey(row.chas as string | null);
      if (k) {
        const { data: ent } = await supabase.from('parque_entradas').select('entrada_em').eq('chassis', k).maybeSingle();
        const v = ent?.entrada_em ?? '';
        setEntradaParque(v); setEntradaOriginal(v);
      }
    }
    setLoadingRow(false);
  }, []);

  // Ao passar o estado para Retail, a data 298 (retail / entrega ao cliente) fica por defeito
  // a data dessa alteração (hoje); continua editável no campo.
  // Igualmente, a passagem de Carteira para Matricula regista a DMAT (data da matrícula) de hoje.
  // Um negócio nGAR que passa a Retail fica GAR (a base de dados faz o mesmo em qualquer origem).
  const setField = <K extends keyof RecordForm>(key: K, val: RecordForm[K]) =>
    setForm(f => {
      const next = { ...f, [key]: val };
      if (key === 'status' && val === 'Retail' && f.status !== 'Retail') {
        next.date298 = hojeIso();
        if (f.gar === 'nGAR') next.gar = 'GAR';
      }
      if (key === 'status' && val === 'Matricula' && f.status === 'Carteira') next.dmat = hojeIso();
      return next;
    });

  const notifyChanged = async () => {
    await refresh();
    window.dispatchEvent(new CustomEvent(RECORDS_CHANGED_EVENT));
  };

  async function save() {
    if (soConsulta) return;
    if (soOsSeus && minhas.length === 0) { toast.error('Não foi possível identificar o teu responsável (iniciais). Contacta a administração.'); return; }
    if (soOsSeus && !(FUNIL_ESTADOS as readonly string[]).includes(form.status)) { toast.error('Só podes gravar negócios do funil (Frio, Morno ou Quente).'); return; }
    setSaving(true);
    const payload = {
      ...form,
      ...(soOsSeus ? { resp: minhas.includes(form.resp.trim().toUpperCase()) ? form.resp.trim().toUpperCase() : minhas[0] } : {}),
      qor: form.qor ? 1 : 0, xev: form.xev ? 1 : 0, bev: form.bev ? 1 : 0,
      m: form.m ? 1 : 0, mpa: form.mpa ? 1 : 0, gkl: form.gkl ? 1 : 0, csc: form.csc ? 1 : 0, ret: form.ret ? 1 : 0,
      neg: form.neg || null, dmat: form.dmat || null, date298: form.date298 || null, dfat: form.dfat || null,
    };
    let { error }: { error: { message: string } | null } = { error: null };
    if (editId && soOsSeus) {
      // Se o negócio saiu entretanto do funil (pedido aprovado), a RLS não dá erro: altera 0 linhas.
      const res = await supabase.from('control_records').update(payload).eq('id', editId).select('id');
      error = res.error ?? (res.data?.length ? null : { message: MUDOU });
    } else if (editId) ({ error } = await supabase.from('control_records').update(payload).eq('id', editId));
    else ({ error } = await supabase.from('control_records').insert(payload));
    if (!error && isAdmin && entradaParque && entradaParque !== entradaOriginal && chassisKey(form.chas)) {
      // Corrige a data de entrada em parque (o trigger só regista a 1.ª, com a data da alteração).
      const { error: e2 } = await supabase.from('parque_entradas')
        .upsert({ chassis: chassisKey(form.chas), entrada_em: entradaParque }, { onConflict: 'chassis' });
      if (e2) toast.error(`Registo gravado, mas a data de entrada em parque não: ${e2.message}`);
    }
    if (!error && podeLeadCme && leadCme !== leadCmeOriginal && encKey(form.enc)) {
      try {
        // Se a ENC mudou, a lead acompanha a nova ENC (a antiga é libertada).
        if (leadCmeEnc && leadCmeEnc !== encKey(form.enc)) await limparLeadCme(leadCmeEnc);
        if (leadCme) await gravarLeadCme(form.enc, leadCme); else await limparLeadCme(form.enc);
      } catch (e) { toast.error(`Registo gravado, mas a Lead CME não: ${(e as Error).message}`); }
    }
    setSaving(false);
    if (error) { toast.error(`Não foi possível gravar o registo: ${error.message}`); return; }
    setOpen(false);
    const criado = !editId ? onCreatedRef.current : undefined;
    onCreatedRef.current = undefined;
    await notifyChanged();
    criado?.();
  }

  async function deleteRecord(id: string): Promise<boolean> {
    let { error }: { error: { message: string } | null } = { error: null };
    if (soOsSeus) {
      const res = await supabase.from('control_records').delete().eq('id', id).select('id');
      error = res.error ?? (res.data?.length ? null : { message: MUDOU });
    } else ({ error } = await supabase.from('control_records').delete().eq('id', id));
    if (error) { toast.error(`Não foi possível eliminar o registo: ${error.message}`); return false; }
    await notifyChanged();
    return true;
  }

  async function remove() {
    if (!editId) return;
    const id = editId;
    setConfirmDelete(false);
    if (await deleteRecord(id)) setOpen(false);
  }

  return (
    <RecordEditorContext.Provider value={{ openEditor, openNew, deleteRecord }}>
      {children}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3 border-b border-border sticky top-0 bg-card z-10">
              <h2 className="text-sm font-semibold">{soConsulta && !loadingRow ? 'Registo (só consulta)' : editId ? 'Editar Registo' : 'Novo Registo'}</h2>
              <button onClick={() => setOpen(false)}><X className="h-4 w-4 text-muted-foreground" /></button>
            </div>

            <FormCtx.Provider value={{ form, setField }}>
            <fieldset disabled={soConsulta} className="min-w-0 p-5 space-y-6">
              {soConsulta && !loadingRow && (
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Só podes editar negócios teus em Frio, Morno ou Quente. Os que já estão em Carteira são geridos pela administração.</p>
              )}
              {loadingRow && <p className="text-xs text-muted-foreground">A carregar registo...</p>}

              <div>
                <h3 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-3">Geral</h3>
                <div className="grid grid-cols-2 gap-3">
                  <SelectField k="status" label="STATUS" opts={soOsSeus && !soConsulta ? [...FUNIL_ESTADOS] : STATUS_OPTS} />
                  <TextField k="neg" label="NEG — Data de negócio" type="date" />
                  {soOsSeus ? (
                    <div>
                      <label className={LABEL_CLS}>RESP — Vendedor</label>
                      <input value={form.resp || (soConsulta ? '' : minhas[0]) || ''} readOnly aria-label="Vendedor responsável" className={`${FIELD_CLS} opacity-70`} />
                    </div>
                  ) : (
                    <ResponsavelField key={editId ?? 'novo'} value={form.resp} options={vendedorInitials(data?.control ?? [], form.resp)} onChange={v => setField('resp', v)} />
                  )}
                  <TextField k="id_cliente" label="ID — Cliente" />
                  <TextField k="biz" label="BIZ — Bizagi" />
                  <div className="col-span-2">
                    <label className="block text-[10px] font-medium text-muted-foreground mb-1">MÊS — Entrega (opcional)</label>
                    <MonthPicker value={form.mes1} onChange={v => setField('mes1', v)} />
                    <p className="text-[10px] text-muted-foreground mt-1">Podes deixar mês e/ou ano por preencher se ainda não há previsão de entrega.</p>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-3">Veículo</h3>
                <div className="grid grid-cols-2 gap-3">
                  <SelectField k="type" label="TYPE" opts={TYPE_OPTS} />
                  {form.type === 'VD' && (
                    <div className="col-span-2">
                      <label className="block text-[10px] font-medium text-muted-foreground mb-1">Viatura demo (opcional)</label>
                      <select value={demoChassis} onChange={e => escolherDemo(e.target.value)} disabled={demos === null && !demosError}
                        className="w-full px-2.5 py-1.5 text-xs bg-background border border-border rounded focus:outline-none focus:ring-1 focus:ring-primary">
                        <option value="">{demos === null && !demosError ? 'A carregar demos...' : '— escolher demo —'}</option>
                        {(demos ?? []).map(d => (
                          <option key={d.chassis} value={d.chassis}>
                            {demoLabel(d)}{demoEmUso.has(d.chassis.trim().toUpperCase()) ? ' (já num negócio)' : ''}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-muted-foreground mt-1">
                        {demosError
                          ? `Não foi possível carregar as demos: ${demosError}`
                          : 'Preenche modelo, versão, chassis, matrícula, encomenda, data de matrícula e BEV/xEV/QoR/M. Podes ajustar depois.'}
                      </p>
                    </div>
                  )}
                  <ChoiceOrTypeField key={`model-${editId ?? 'novo'}`} label="MODEL" inputLabel="Novo modelo" placeholder="Modelo"
                    value={form.model} options={modelOptions(data?.control ?? [], form.model)} onChange={v => setField('model', v)} />
                  <ChoiceOrTypeField key={`version-${editId ?? 'novo'}`} label="VERSION" inputLabel="Nova versão" placeholder="Versão"
                    value={form.version} options={versionOptions(data?.control ?? [], form.model, form.version)} onChange={v => setField('version', v)} />
                  <SelectField k="gar" label="GAR — Garantia de entrega" opts={GAR_OPTS} />
                  <TextField k="enc" label="ENC — Encomenda" />
                  <TextField k="mat" label="MAT — Matrícula" />
                  <TextField k="chas" label="CHAS — Chassis" />
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-3">Pagamento</h3>
                <div className="grid grid-cols-2 gap-3">
                  <SelectField k="fin" label="FIN — Forma de pagamento" opts={FIN_OPTS} />
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-3">Classificação</h3>
                <div className="flex flex-wrap gap-2">
                  {CLASS_FLAGS.map(flag => {
                    const active = !!form[flag];
                    return (
                      <button key={flag} type="button" onClick={() => setField(flag, active ? 0 : 1)}
                        className={`px-3 py-1.5 text-xs rounded-full font-semibold border transition-colors ${
                          active ? 'bg-amber-500 text-black border-amber-500'
                                 : 'bg-background text-muted-foreground border-border hover:border-amber-400 hover:text-amber-400'
                        }`}>
                        {CLASS_LABELS[flag]}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-muted-foreground mt-1.5">Podes seleccionar várias em simultâneo</p>
              </div>

              <div>
                <h3 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-3">Datas</h3>
                <div className="grid grid-cols-2 gap-3">
                  <TextField k="week198" label="198 — Semana prevista" />
                  <TextField k="dmat" label="DMAT — Data da matrícula" type="date" />
                  <TextField k="date298" label="298 — Retail / Entrega cliente" type="date" />
                  <TextField k="dfat" label="DFAT — Data da fatura" type="date" />
                  {isAdmin && editId && String(form.week198 ?? '').toUpperCase().includes('P') && chassisKey(form.chas) && (
                    <div>
                      <label className={LABEL_CLS}>Entrada em parque (lead time)</label>
                      <input type="date" value={entradaParque} onChange={e => setEntradaParque(e.target.value)} className={FIELD_CLS} />
                    </div>
                  )}
                </div>
                {form.bev === 1 && (
                  <div className="mt-3 max-w-[50%] pr-1.5">
                    <label className={LABEL_CLS}>Lead CME — aberta em (wallbox BMW)</label>
                    {!encKey(form.enc) ? (
                      <p className="text-[10px] text-muted-foreground">Preenche a ENC para associar a Lead CME.</p>
                    ) : podeLeadCme ? (
                      <input type="date" max={hojeIso()} value={leadCme} onChange={e => setLeadCme(e.target.value)} className={FIELD_CLS} />
                    ) : (
                      <p className="text-xs">{leadCme ? leadCme.split('-').reverse().join('/') : 'Ainda por abrir'}</p>
                    )}
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground mt-1.5">Ao passar o estado para Retail, a data 298 fica preenchida com a data de hoje; ao passar de Carteira para Matricula, a DMAT (podes alterá-las).</p>
              </div>

              <div>
                <h3 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-3">Observações</h3>
                <textarea value={form.obs ?? ''} onChange={e => setField('obs', e.target.value)} rows={3}
                  className="w-full px-2.5 py-1.5 text-xs bg-background border border-border rounded focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                  placeholder="Notas adicionais..." />
              </div>
            </fieldset>
            </FormCtx.Provider>

            <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-border sticky bottom-0 bg-card">
              <div>
                {editId && !soConsulta && (
                  confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground">Eliminar?</span>
                      <button onClick={remove} className="px-2.5 py-1.5 text-xs bg-destructive text-white rounded hover:bg-destructive/90">Sim, eliminar</button>
                      <button onClick={() => setConfirmDelete(false)} className="px-2.5 py-1.5 text-xs border border-border rounded hover:bg-muted">Não</button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmDelete(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-destructive border border-destructive/30 rounded hover:bg-destructive/10 transition-colors">
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </button>
                  )
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setOpen(false)} className="px-3 py-1.5 text-xs border border-border rounded hover:bg-muted transition-colors">{soConsulta ? 'Fechar' : 'Cancelar'}</button>
                {!soConsulta && <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-amber-500 text-black font-semibold rounded hover:bg-amber-400 disabled:opacity-50 transition-colors">
                  <Check className="h-3.5 w-3.5" />{saving ? 'A guardar...' : 'Guardar'}
                </button>}
              </div>
            </div>
          </div>
        </div>
      )}
    </RecordEditorContext.Provider>
  );
}
