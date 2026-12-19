import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, BellRing, Check, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  apagarLembrete, atalhos, criarLembrete, listarLembretes, paraInputLocal, validarLembrete, type Lembrete,
} from '@/lib/lembretes';
import { pushSupported, subscribeToPush } from '@/lib/prospecPush';

const fmtQuando = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit' })} · ${d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
};

/** Este dispositivo já recebe Web Push? (null enquanto não se sabe) */
async function temSubscricao(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL || '/');
    return !!(await reg?.pushManager.getSubscription());
  } catch { return false; }
}

/** Lembretes pessoais: botão "+ Lembrete" no cabeçalho do Diário que abre um pop-up para agendar
 *  (recebe-se por notificação à hora marcada) e ver/apagar os já agendados. O número no botão
 *  conta os lembretes por enviar. */
export function LembreteBotao({ email }: { email: string | null }) {
  const [open, setOpen] = useState(false);
  const [lista, setLista] = useState<Lembrete[]>([]);
  const [ativo, setAtivo] = useState(true);
  const [texto, setTexto] = useState('');
  const [quando, setQuando] = useState('');
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState<boolean | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await listarLembretes();
      setLista(r.lembretes);
      setAtivo(r.ativo);
    } catch { /* silencioso: o cartão fica vazio */ }
  }, []);

  useEffect(() => {
    void carregar();
    void temSubscricao().then(setPush);
    // Atualiza o estado (agendado → enviado) enquanto a página está aberta.
    const id = window.setInterval(carregar, 60_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = quando ? new Date(quando) : null;
    const erro = validarLembrete(texto, data);
    if (erro) { toast.error(erro); return; }
    if (!email) return;
    setBusy(true);
    try {
      await criarLembrete(texto, data!, email);
      toast.success(`Lembrete agendado para ${fmtQuando(data!.toISOString())}.`);
      setTexto(''); setQuando('');
      await carregar();
    } catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); }
  };

  const apagar = async (id: string) => {
    try { await apagarLembrete(id); setLista(l => l.filter(x => x.id !== id)); }
    catch (err) { toast.error((err as Error).message); }
  };

  const ativarPush = async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast.error('As notificações estão bloqueadas neste browser.'); return; }
      await subscribeToPush(email);
      setPush(true);
      toast.success('Vais receber os lembretes neste dispositivo, mesmo com a app fechada.');
    } catch (err) { toast.error((err as Error).message || 'Não foi possível ativar as notificações.'); }
  };

  // Base ainda sem a tabela (migração por aplicar): o cartão não aparece.
  if (!ativo) return null;

  const pendentes = lista.filter(l => !l.disparado_em);
  const enviados = lista.filter(l => l.disparado_em).reverse();

  return (
    <>
      <Button type="button" size="sm" variant="secondary" className="h-8 gap-1.5 text-xs" onClick={() => setOpen(true)}
        data-testid="painel-lembrete-botao">
        <Plus className="h-3.5 w-3.5" /> Lembrete
        {pendentes.length > 0 && (
          <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground"
            aria-label={`${pendentes.length} agendado${pendentes.length !== 1 ? 's' : ''}`}>{pendentes.length}</span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" data-testid="painel-lembretes">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><AlarmClock className="h-4 w-4 text-primary" /> Lembretes</DialogTitle>
            <DialogDescription>Chegam-te por notificação à hora marcada.</DialogDescription>
          </DialogHeader>

          <form onSubmit={guardar} className="mt-2 space-y-2">
            <Input value={texto} onChange={e => setTexto(e.target.value)} maxLength={300} placeholder="Ligar ao cliente, confirmar entrega…"
              aria-label="Texto do lembrete" />
            <div className="flex flex-wrap items-center gap-1.5">
              <Input type="datetime-local" value={quando} min={paraInputLocal(new Date())} onChange={e => setQuando(e.target.value)}
                aria-label="Data e hora do lembrete" className="h-8 w-auto flex-1 text-xs" />
              {atalhos().map(a => (
                <button key={a.label} type="button" onClick={() => setQuando(paraInputLocal(a.quando))}
                  className="h-8 rounded-md border border-border px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">{a.label}</button>
              ))}
              <Button type="submit" size="sm" className="h-8 gap-1" disabled={busy || !texto.trim() || !quando}>
                <Plus className="h-3.5 w-3.5" /> Agendar
              </Button>
            </div>
          </form>

          {push === false && pushSupported() && (
            <button type="button" onClick={ativarPush}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
              <BellRing className="h-3.5 w-3.5" /> Receber os lembretes neste dispositivo (também com a app fechada)
            </button>
          )}

          {(pendentes.length > 0 || enviados.length > 0) && (
            <ul className="mt-1 max-h-64 divide-y divide-border/60 overflow-y-auto" data-testid="lembretes-lista">
              {[...pendentes, ...enviados].map(l => {
                const feito = !!l.disparado_em;
                return (
                  <li key={l.id} className="flex items-center gap-2 py-1.5">
                    <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded-md',
                      feito ? 'bg-emerald-500/10 text-emerald-600' : 'bg-primary/10 text-primary')}>
                      {feito ? <Check className="h-3.5 w-3.5" /> : <AlarmClock className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className={cn('truncate text-sm', feito && 'text-muted-foreground line-through')}>{l.texto}</div>
                      <div className="text-xs text-muted-foreground">{fmtQuando(l.quando)}{feito ? ' · enviado' : ''}</div>
                    </div>
                    <button type="button" onClick={() => apagar(l.id)} aria-label={`Apagar o lembrete ${l.texto}`}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
