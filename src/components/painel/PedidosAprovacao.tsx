import { useState } from 'react';
import { Check, Clock, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { decidirPedido, REGRAS, textoPedido, type PedidoPainel, type RegraId } from '@/lib/painel';

/* Pedidos de aprovação do Diário e do Funil (passar a Carteira). As alterações de quem não é administrador (dar baixa, repor,
 * Bizagi, entrega, reagendar) ficam aqui à espera: o administrador aprova (entra em vigor) ou
 * rejeita, e quem pediu recebe uma notificação. Os outros veem só os seus pedidos pendentes. */

const origem = (regra: string) => regra === 'funil' ? 'Funil' : REGRAS[regra as RegraId]?.titulo ?? regra;

interface Props {
  pedidos: PedidoPainel[];
  isAdmin: boolean;
  onMudou: () => Promise<void> | void;
}

const quando = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' })} · ${d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
};

export function PedidosAprovacao({ pedidos, isAdmin, onMudou }: Props) {
  const [busy, setBusy] = useState<number | null>(null);
  const [notas, setNotas] = useState<Record<number, string>>({});
  if (pedidos.length === 0) return null;

  const decidir = async (p: PedidoPainel, aprovar: boolean) => {
    setBusy(p.id);
    try {
      await decidirPedido(p.id, aprovar, notas[p.id]);
      toast.success(aprovar ? 'Pedido aprovado: a alteração já está em vigor.' : 'Pedido rejeitado.');
      await onMudou();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section data-testid="painel-pedidos" aria-label="Pedidos de aprovação"
      className="relative overflow-hidden rounded-xl border border-amber-500/40 bg-card shadow-sm">
      <span className="absolute inset-x-0 top-0 h-0.5 bg-amber-500" aria-hidden />
      <header className="flex items-start gap-3 px-4 pt-4 pb-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-600">
          {isAdmin ? <ShieldCheck className="h-[18px] w-[18px]" /> : <Clock className="h-[18px] w-[18px]" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold leading-snug">{isAdmin ? 'Pedidos por aprovar' : 'Os meus pedidos por aprovar'}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {isAdmin
              ? 'Alterações pedidas pelos vendedores. Só entram em vigor quando as aprovas.'
              : 'Enviados ao administrador. Entram em vigor quando forem aprovados.'}
          </p>
        </div>
        <span className="grid h-7 min-w-[1.75rem] place-items-center rounded-full bg-amber-500/15 px-2 text-sm font-bold tabular-nums text-amber-700 dark:text-amber-400">{pedidos.length}</span>
      </header>
      <ul className="divide-y divide-border/60 px-4 pb-3">
        {pedidos.map(p => (
          <li key={p.id} className="py-2.5" data-testid={`pedido-${p.id}`}>
            <div className="text-sm font-medium">{textoPedido(p)}</div>
            <div className="text-xs text-muted-foreground">
              {p.descricao || origem(p.regra)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {isAdmin && <>{p.created_by_nome || p.created_by.split('@')[0]} · </>}
              {origem(p.regra)} · {quando(p.created_at)}
              {p.dados?.nota ? ` · “${p.dados.nota}”` : ''}
            </div>
            {isAdmin && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Input value={notas[p.id] ?? ''} onChange={e => setNotas(n => ({ ...n, [p.id]: e.target.value }))}
                  placeholder="Nota para o vendedor (opcional)" maxLength={300} aria-label="Nota para o vendedor"
                  className="h-8 min-w-[10rem] flex-1 text-xs" />
                <Button size="sm" className="h-8 gap-1 text-xs" disabled={busy !== null} onClick={() => decidir(p, true)}>
                  <Check className="h-3.5 w-3.5" /> Aprovar
                </Button>
                <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" disabled={busy !== null} onClick={() => decidir(p, false)}>
                  <X className="h-3.5 w-3.5" /> Rejeitar
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
