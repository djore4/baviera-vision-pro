import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MonthPicker, hojeIso } from '@/components/RecordEditor';
import { pedirPassagemCarteira } from '@/lib/painel';
import type { ControlRecord } from '@/types/data';

/* Passar um negócio do funil a Carteira: o vendedor preenche a data de negócio e o mês de entrega
 * e o pedido segue para o administrador (função funil_pedir_carteira). */

/** O que falta no negócio para poder ser pedido (a base de dados exige o mesmo). */
export function camposEmFalta(r: Pick<ControlRecord, 'cliente' | 'model' | 'type'>): string[] {
  return ([['cliente', r.cliente], ['tipo', r.type], ['modelo', r.model]] as const)
    .filter(([, v]) => !(v ?? '').trim()).map(([n]) => n);
}

export function PassarNegocioDialog({ negocio, onClose, onEditar, onPedido }: {
  negocio: ControlRecord | null;
  onClose: () => void;
  onEditar: (id: string) => void;
  onPedido: () => Promise<void> | void;
}) {
  const [neg, setNeg] = useState('');
  const [mes, setMes] = useState('');
  const [nota, setNota] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!negocio) return;
    setNeg(negocio.neg ? hojeIso(negocio.neg) : hojeIso());
    setMes(/^\d{4}\/\d{2}$/.test(negocio.mes1 ?? '') ? negocio.mes1 : '');
    setNota('');
  }, [negocio]);

  if (!negocio) return null;
  const falta = camposEmFalta(negocio);
  const mesOk = /^\d{4}\/\d{2}$/.test(mes) && mes >= hojeIso().slice(0, 7).replace('-', '/');

  const enviar = async () => {
    setBusy(true);
    try {
      await pedirPassagemCarteira(negocio.id!, { neg, mes, nota });
      toast.success('Pedido enviado. Recebes uma notificação quando for decidido.');
      onClose();
      await onPedido();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Passar a negócio</DialogTitle>
          <DialogDescription>
            {[negocio.cliente, [negocio.model, negocio.version].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}
          </DialogDescription>
        </DialogHeader>
        {falta.length > 0 ? (
          <>
            <p className="text-sm">Antes de pedir, preenche na ficha: <strong>{falta.join(', ')}</strong>.</p>
            <DialogFooter>
              <Button onClick={() => { onClose(); onEditar(negocio.id!); }}>Abrir a ficha</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="space-y-3">
              <div>
                <label htmlFor="pn-neg" className="mb-1 block text-xs font-medium text-muted-foreground">Data de negócio</label>
                <Input id="pn-neg" type="date" max={hojeIso()} value={neg} onChange={e => setNeg(e.target.value)} />
              </div>
              <div role="group" aria-label="Mês de entrega previsto">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">Mês de entrega previsto</span>
                <MonthPicker value={mes} onChange={setMes} />
                {mes !== '' && !mesOk && <p className="mt-1 text-xs text-muted-foreground">Escolhe mês e ano, a partir do mês atual.</p>}
              </div>
              <div>
                <label htmlFor="pn-nota" className="mb-1 block text-xs font-medium text-muted-foreground">Nota para o administrador (opcional)</label>
                <Input id="pn-nota" maxLength={300} value={nota} onChange={e => setNota(e.target.value)} />
              </div>
              <p className="text-xs text-muted-foreground">
                O negócio só entra em Carteira depois de aprovado. A partir daí deixas de o poder editar.
              </p>
            </div>
            <DialogFooter>
              <Button onClick={enviar} disabled={busy || !neg || neg > hojeIso() || !mesOk}>{busy ? 'A enviar…' : 'Enviar pedido'}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
