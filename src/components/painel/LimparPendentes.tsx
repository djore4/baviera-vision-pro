import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Eraser, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn, toLocalIsoDay } from '@/lib/utils';
import {
  darBaixa, MODO_LIMPEZA, reagendarEntrega, registarBizagi, registarEntrega, type AlertaGrupo, type AlertaItem,
} from '@/lib/painel';
import { proximosMeses } from '@/components/painel/AcaoSheet';
import { DiasChip } from '@/components/painel/AlertaCard';

/* ── Limpar pendentes (administrador) ────────────────────────────────────────
 * Por cartão, em lote. Conforme a regra:
 *  - avisos sem dado a preencher (parque, financiamento, Lead CME, fim do mês, preços, prémios):
 *    escolhem-se as linhas e dá-se baixa (sai para toda a equipa; repõe-se em "Baixas recentes");
 *  - sem Bizagi: o nº Bizagi por linha;
 *  - matriculada sem certificado: a data do certificado de entrega por linha;
 *  - entrega em atraso: entregue (data) ou reagendar (mês) por linha.
 * Nestas três, "não aplicável" esconde o aviso sem mexer nos dados e exige uma nota.
 * ──────────────────────────────────────────────────────────────────────────── */

type Acao = 'limpar' | 'dado' | 'entregue' | 'reagendar' | 'na';
interface Escolha { acao: Acao; valor: string }

/** Datas que o administrador pode registar como entrega (ver migração painel_limpar_admin). */
export const ADMIN_DIAS_ENTREGA = 730;

interface Props {
  grupo: AlertaGrupo | null;
  email: string | null;
  onClose: () => void;
  /** Depois de gravar: recarregar dados e baixas. */
  onFeito: () => Promise<void> | void;
}

export function LimparPendentes({ grupo, email, onClose, onFeito }: Props) {
  return (
    <Dialog open={!!grupo} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-2xl" data-testid="limpar-pendentes">
        {grupo && <Corpo key={grupo.regra.id} grupo={grupo} email={email} onClose={onClose} onFeito={onFeito} />}
      </DialogContent>
    </Dialog>
  );
}

/** Uma linha pode ser limpa? (a escolha está completa) */
function valida(e: Escolha | undefined, hojeIso: string, minIso: string): boolean {
  if (!e) return false;
  switch (e.acao) {
    case 'limpar': case 'na': case 'reagendar': return true;
    case 'dado': return e.valor.trim().length > 0 && e.valor.trim().length <= 40;
    case 'entregue': return !!e.valor && e.valor <= hojeIso && e.valor >= minIso;
  }
}

function Corpo({ grupo, email, onClose, onFeito }: Omit<Props, 'grupo'> & { grupo: AlertaGrupo }) {
  const { regra, itens } = grupo;
  const modo = MODO_LIMPEZA[regra.id];
  // Só se limpa o que tem chave (registo ou evento): os restantes não têm onde ficar a baixa.
  const linhas = useMemo(() => itens.filter(i => !!i.chave), [itens]);
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({});
  const [nota, setNota] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const hoje = new Date();
  const hojeIso = toLocalIsoDay(hoje);
  const minIso = toLocalIsoDay(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - ADMIN_DIAS_ENTREGA));
  const meses = proximosMeses(hoje);

  const set = (id: string, e: Escolha | null) => setEscolhas(prev => {
    const next = { ...prev };
    if (e) next[id] = e; else delete next[id];
    return next;
  });

  const ativas = linhas.filter(i => valida(escolhas[i.id], hojeIso, minIso));
  const comNa = ativas.some(i => escolhas[i.id].acao === 'na');
  const faltaNota = comNa && !nota.trim();
  const todasMarcadas = linhas.length > 0 && linhas.every(i => escolhas[i.id]?.acao === (modo === 'baixa' ? 'limpar' : 'na'));

  const marcarTodas = (on: boolean) => setEscolhas(() => {
    if (!on) return {};
    const acao: Acao = modo === 'baixa' ? 'limpar' : 'na';
    return Object.fromEntries(linhas.map(i => [i.id, { acao, valor: '' }]));
  });

  const executar = (i: AlertaItem): Promise<void> => {
    const e = escolhas[i.id];
    const descricao = `${i.titulo} · ${i.detalhe}`;
    const baixa = (motivo: string) => darBaixa({ regra: regra.id, recordId: i.chave!, motivo, nota, descricao, email: email ?? '' });
    switch (e.acao) {
      case 'limpar': return baixa('limpo-admin');
      case 'na': return baixa('nao-aplicavel');
      case 'dado': return registarBizagi(i.chave!, e.valor.trim());
      case 'entregue': return registarEntrega(i.chave!, e.valor);
      case 'reagendar': return reagendarEntrega(i.chave!, e.valor || meses[1].valor);
    }
  };

  const limpar = async () => {
    if (ativas.length === 0 || faltaNota) return;
    setBusy(true);
    const res = await Promise.allSettled(ativas.map(executar));
    const falhas: Record<string, string> = {};
    res.forEach((r, k) => { if (r.status === 'rejected') falhas[ativas[k].id] = (r.reason as Error)?.message ?? 'Erro'; });
    const ok = ativas.length - Object.keys(falhas).length;
    if (ok > 0) toast.success(`${ok} pendente${ok !== 1 ? 's' : ''} limpo${ok !== 1 ? 's' : ''}.`);
    if (Object.keys(falhas).length > 0) toast.error(`${Object.keys(falhas).length} não ${Object.keys(falhas).length !== 1 ? 'foram limpos' : 'foi limpo'}: vê o erro em cada linha.`);
    await onFeito();
    if (!vivo.current) return;
    setBusy(false);
    if (Object.keys(falhas).length === 0) { onClose(); return; }
    setErros(falhas);
    // Fica só o que falhou, para corrigir e tentar outra vez.
    setEscolhas(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => falhas[id])));
  };

  const descricaoModo = {
    baixa: 'Escolhe os avisos a limpar. Saem do Diário para toda a equipa e ficam em "Baixas recentes" (podem ser repostos).',
    bizagi: 'Indica o nº Bizagi de cada negócio. Se não se aplicar, marca "Não aplicável" (o aviso sai, mas o Bizagi continua vazio).',
    certificado: 'Indica a data do certificado de entrega (passa o negócio a Retail). Se não é Retail nosso (só fatura, entregue por outra concessão), marca "Só fatura / não aplicável": o aviso sai sem registar data.',
    atraso: 'Para cada negócio: entregue (com data, só matriculadas), reagendar para outro mês, ou "Não aplicável".',
  }[modo];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Eraser className="h-4 w-4" /> Limpar pendentes · {regra.titulo}</DialogTitle>
        <DialogDescription>{descricaoModo}</DialogDescription>
      </DialogHeader>

      <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <Checkbox checked={todasMarcadas} onCheckedChange={v => marcarTodas(v === true)} aria-label={modo === 'baixa' ? 'Selecionar todos' : 'Todos não aplicáveis'} />
          {modo === 'baixa' ? 'Selecionar todos' : 'Marcar todos como não aplicáveis'}
        </label>
        <span>{ativas.length} de {linhas.length}</span>
      </div>

      <ul className="-mx-1 min-h-0 flex-1 divide-y divide-border/60 overflow-auto px-1">
        {linhas.map(i => {
          const e = escolhas[i.id];
          const erro = erros[i.id];
          const temMat = !!i.registo?.mat.trim();
          return (
            <li key={i.id} className="py-2" data-testid={`limpar-linha-${i.id}`}>
              <div className="flex items-center gap-2">
                {modo === 'baixa' && (
                  <Checkbox checked={e?.acao === 'limpar'} aria-label={`Limpar ${i.titulo}`}
                    onCheckedChange={v => set(i.id, v === true ? { acao: 'limpar', valor: '' } : null)} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{i.titulo}</div>
                  <div className="truncate text-xs text-muted-foreground">{i.detalhe}</div>
                </div>
                {i.resp && <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">{i.resp}</span>}
                <DiasChip item={i} />
              </div>

              {modo !== 'baixa' && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-0 sm:pl-1">
                  {modo === 'bizagi' && (
                    <Input value={e?.acao === 'dado' ? e.valor : ''} disabled={e?.acao === 'na'} maxLength={40}
                      placeholder="Nº Bizagi" aria-label={`Nº Bizagi de ${i.titulo}`} className="h-8 w-40"
                      onChange={ev => set(i.id, ev.target.value.trim() ? { acao: 'dado', valor: ev.target.value } : null)} />
                  )}
                  {modo === 'certificado' && (
                    <Input type="date" value={e?.acao === 'entregue' ? e.valor : ''} disabled={e?.acao === 'na'} min={minIso} max={hojeIso}
                      aria-label={`Data do certificado de ${i.titulo}`} className="h-8 w-40"
                      onChange={ev => set(i.id, ev.target.value ? { acao: 'entregue', valor: ev.target.value } : null)} />
                  )}
                  {modo === 'atraso' && (
                    <>
                      <select aria-label={`Ação para ${i.titulo}`} value={e?.acao ?? ''}
                        className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                        onChange={ev => {
                          const a = ev.target.value as Acao | '';
                          set(i.id, !a ? null : { acao: a, valor: a === 'reagendar' ? meses[1].valor : a === 'entregue' ? hojeIso : '' });
                        }}>
                        <option value="">— manter —</option>
                        <option value="entregue" disabled={!temMat}>Entregue em…{temMat ? '' : ' (sem matrícula)'}</option>
                        <option value="reagendar">Reagendar para…</option>
                        <option value="na">Não aplicável</option>
                      </select>
                      {e?.acao === 'entregue' && (
                        <Input type="date" value={e.valor} min={minIso} max={hojeIso} aria-label={`Data de entrega de ${i.titulo}`} className="h-8 w-40"
                          onChange={ev => set(i.id, { acao: 'entregue', valor: ev.target.value })} />
                      )}
                      {e?.acao === 'reagendar' && (
                        <select aria-label={`Mês de entrega de ${i.titulo}`} value={e.valor}
                          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                          onChange={ev => set(i.id, { acao: 'reagendar', valor: ev.target.value })}>
                          {meses.map(m => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
                        </select>
                      )}
                    </>
                  )}
                  {modo !== 'atraso' && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox checked={e?.acao === 'na'} aria-label={`Não aplicável: ${i.titulo}`}
                        onCheckedChange={v => set(i.id, v === true ? { acao: 'na', valor: '' } : null)} />
                      {modo === 'certificado' ? 'Só fatura / não aplicável' : 'Não aplicável'}
                    </label>
                  )}
                </div>
              )}
              {erro && <p className="mt-1 text-xs text-destructive">{erro}</p>}
            </li>
          );
        })}
      </ul>

      <div className="space-y-1">
        <Textarea value={nota} onChange={e => setNota(e.target.value)} rows={2} maxLength={300} aria-label="Nota"
          placeholder={modo === 'baixa' ? 'Nota (opcional): porque se limpam estes avisos' : 'Nota: obrigatória para os "não aplicáveis"'}
          className={cn(faltaNota && 'border-destructive')} />
        {faltaNota && <p className="text-xs text-destructive">Escreve uma nota a explicar os "não aplicáveis".</p>}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button onClick={limpar} disabled={busy || ativas.length === 0 || faltaNota} className="gap-2">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eraser className="h-4 w-4" />}
          Limpar {ativas.length > 0 ? ativas.length : ''}
        </Button>
      </DialogFooter>
    </>
  );
}
