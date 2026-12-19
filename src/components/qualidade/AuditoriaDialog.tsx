import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TIPOS_AUDITORIA, validarAuditoria, type AuditoriaForm } from '@/lib/qualidade';

/* Registo de uma auditoria (Kaizen, Retail Standard, PGO+…). */

export function AuditoriaDialog({ aberto, inicial, equipas, locais, onClose, onSave }: {
  aberto: boolean;
  inicial: AuditoriaForm;
  equipas: string[];
  locais: string[];
  onClose: () => void;
  onSave: (f: AuditoriaForm) => Promise<void>;
}) {
  const [f, setF] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [aGravar, setAGravar] = useState(false);
  useEffect(() => { if (aberto) { setF(inicial); setErro(null); } }, [aberto, inicial]);
  const set = <K extends keyof AuditoriaForm>(k: K, v: AuditoriaForm[K]) => setF(p => ({ ...p, [k]: v }));

  const gravar = async () => {
    const e = validarAuditoria(f);
    if (e) { setErro(e); return; }
    setAGravar(true);
    try { await onSave(f); } catch (err) { setErro((err as Error).message); } finally { setAGravar(false); }
  };

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Auditoria</DialogTitle>
          <DialogDescription>O resultado e a maturidade ficam para a evolução da equipa.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="a-data">Data</Label>
            <Input id="a-data" type="date" value={f.data} onChange={e => set('data', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Tipo</Label>
            <Select value={f.tipo} onValueChange={v => set('tipo', v as AuditoriaForm['tipo'])}>
              <SelectTrigger aria-label="Tipo"><SelectValue /></SelectTrigger>
              <SelectContent>{TIPOS_AUDITORIA.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="a-equipa">Equipa</Label>
            <Input id="a-equipa" list="a-equipas" value={f.equipa} onChange={e => set('equipa', e.target.value)} placeholder="Ex.: Oficina" />
            <datalist id="a-equipas">{equipas.map(x => <option key={x} value={x} />)}</datalist>
          </div>
          <div className="space-y-1">
            <Label htmlFor="a-local">Local</Label>
            <Input id="a-local" list="a-locais" value={f.local} onChange={e => set('local', e.target.value)} />
            <datalist id="a-locais">{locais.map(x => <option key={x} value={x} />)}</datalist>
          </div>
          <div className="space-y-1">
            <Label htmlFor="a-res">Resultado (%)</Label>
            <Input id="a-res" inputMode="decimal" value={f.resultado} onChange={e => set('resultado', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="a-mat">Maturidade</Label>
            <Input id="a-mat" value={f.maturidade} onChange={e => set('maturidade', e.target.value)} placeholder="Ex.: Autónomo" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="a-obs">Observações</Label>
            <Textarea id="a-obs" rows={3} value={f.obs} onChange={e => set('obs', e.target.value)} />
          </div>
        </div>
        {erro && <p className="rounded border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">{erro}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={aGravar}>Cancelar</Button>
          <Button onClick={gravar} disabled={aGravar}>{aGravar && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Gravar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
