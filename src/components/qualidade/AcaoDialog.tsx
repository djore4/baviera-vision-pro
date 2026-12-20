import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ESTADOS, MARCAS, ORIGENS, PRIORIDADES, TEMAS, estadoDef, fmtDia, tipoAuditoriaLabel, validarAcao,
  type AcaoForm, type Auditoria, type OcorrenciaResumo,
} from '@/lib/qualidade';

/* Formulário de criação/edição de uma ação de Qualidade. */

const NENHUMA = '__nenhuma__';

export function AcaoDialog({ aberto, titulo, inicial, responsaveis, gestoras, locais, auditorias, ocorrencias, onClose, onSave }: {
  aberto: boolean;
  titulo: string;
  inicial: AcaoForm;
  responsaveis: string[];
  gestoras: string[];
  locais: string[];
  auditorias: Auditoria[];
  ocorrencias: OcorrenciaResumo[];
  onClose: () => void;
  onSave: (f: AcaoForm) => Promise<void>;
}) {
  const [f, setF] = useState<AcaoForm>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [aGravar, setAGravar] = useState(false);
  useEffect(() => { if (aberto) { setF(inicial); setErro(null); } }, [aberto, inicial]);

  const set = <K extends keyof AcaoForm>(k: K, v: AcaoForm[K]) => setF(p => ({ ...p, [k]: v }));

  const gravar = async () => {
    const e = validarAcao(f);
    if (e) { setErro(e); return; }
    setAGravar(true);
    try { await onSave(f); } catch (err) { setErro((err as Error).message); } finally { setAGravar(false); }
  };

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>Quem executa, quem acompanha e até quando.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="q-titulo">Título</Label>
            <Input id="q-titulo" value={f.titulo} onChange={e => set('titulo', e.target.value)} placeholder="Ex.: Substituir a sinalética da entrada" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="q-desc">Descrição</Label>
            <Textarea id="q-desc" rows={3} value={f.descricao} onChange={e => set('descricao', e.target.value)} />
          </div>

          <Campo label="Tema">
            <Select value={f.tema} onValueChange={v => set('tema', v as AcaoForm['tema'])}>
              <SelectTrigger aria-label="Tema"><SelectValue /></SelectTrigger>
              <SelectContent>{TEMAS.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>
          <Campo label="Origem">
            <Select value={f.origem} onValueChange={v => set('origem', v as AcaoForm['origem'])}>
              <SelectTrigger aria-label="Origem"><SelectValue /></SelectTrigger>
              <SelectContent>{ORIGENS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>

          <div className="space-y-1">
            <Label htmlFor="q-resp">Responsável</Label>
            <Input id="q-resp" list="q-resps" value={f.responsavel} onChange={e => set('responsavel', e.target.value)} placeholder="Quem tem de executar" />
            <datalist id="q-resps">{responsaveis.map(r => <option key={r} value={r} />)}</datalist>
          </div>
          <div className="space-y-1">
            <Label htmlFor="q-gest">Gestora</Label>
            <Input id="q-gest" list="q-gests" value={f.gestora} onChange={e => set('gestora', e.target.value)} placeholder="Quem acompanha" />
            <datalist id="q-gests">{gestoras.map(g => <option key={g} value={g} />)}</datalist>
          </div>

          <div className="space-y-1">
            <Label htmlFor="q-prazo">Prazo</Label>
            <Input id="q-prazo" type="date" value={f.prazo} onChange={e => set('prazo', e.target.value)} />
          </div>
          <Campo label="Prioridade">
            <Select value={f.prioridade} onValueChange={v => set('prioridade', v as AcaoForm['prioridade'])}>
              <SelectTrigger aria-label="Prioridade"><SelectValue /></SelectTrigger>
              <SelectContent>{PRIORIDADES.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>

          <Campo label="Estado">
            <Select value={f.estado} onValueChange={v => set('estado', v as AcaoForm['estado'])}>
              <SelectTrigger aria-label="Estado"><SelectValue /></SelectTrigger>
              <SelectContent>{ESTADOS.map(e => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}</SelectContent>
            </Select>
          </Campo>
          <div className="space-y-1">
            <Label htmlFor="q-local">Local</Label>
            <Input id="q-local" list="q-locais" value={f.local} onChange={e => set('local', e.target.value)} />
            <datalist id="q-locais">{locais.map(l => <option key={l} value={l} />)}</datalist>
          </div>

          <Campo label="Marca">
            <Select value={f.marca || NENHUMA} onValueChange={v => set('marca', v === NENHUMA ? '' : v as AcaoForm['marca'])}>
              <SelectTrigger aria-label="Marca"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUMA}>Todas / não se aplica</SelectItem>
                {MARCAS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
          <div className="space-y-1">
            <Label htmlFor="q-custo">Custo (€)</Label>
            <Input id="q-custo" inputMode="decimal" value={f.custo} onChange={e => set('custo', e.target.value)} placeholder="Opcional" />
          </div>

          <Campo label="Auditoria de origem">
            <Select value={f.auditoria_id || NENHUMA} onValueChange={v => set('auditoria_id', v === NENHUMA ? '' : v)}>
              <SelectTrigger aria-label="Auditoria de origem"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUMA}>Nenhuma</SelectItem>
                {auditorias.map(a => <SelectItem key={a.id} value={a.id}>{fmtDia(a.data)} · {tipoAuditoriaLabel(a.tipo)} · {a.equipa}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
          <Campo label="Ocorrência de Instalações">
            <Select value={f.ocorrencia_id || NENHUMA} onValueChange={v => set('ocorrencia_id', v === NENHUMA ? '' : v)}>
              <SelectTrigger aria-label="Ocorrência de Instalações"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUMA}>Nenhuma</SelectItem>
                {ocorrencias.map(o => <SelectItem key={o.id} value={o.id}>{o.titulo}{o.zona ? ` · ${o.zona}` : ''} ({o.estado})</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">A ação aparece no tab Instalações só para leitura; o estado controla-se aqui.</p>
          </Campo>

          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch id="q-evid" checked={f.evidencia_exigida} onCheckedChange={v => set('evidencia_exigida', v)} />
            <Label htmlFor="q-evid">A marca exige evidência do fecho</Label>
          </div>
          {(f.evidencia_exigida || f.evidencia_url) && (
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="q-evurl">Ligação para a evidência</Label>
              <Input id="q-evurl" value={f.evidencia_url} onChange={e => set('evidencia_url', e.target.value)} placeholder="https://… (SharePoint, foto, documento)" />
            </div>
          )}
        </div>

        {erro && <p className="rounded border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">{erro}</p>}
        {f.estado === 'fechada' && <p className="text-[11px] text-muted-foreground">Ao gravar fica {estadoDef('fechada').label.toLowerCase()} com a data de hoje.</p>}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={aGravar}>Cancelar</Button>
          <Button onClick={gravar} disabled={aGravar}>{aGravar && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Gravar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const Campo = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1"><Label>{label}</Label>{children}</div>
);
