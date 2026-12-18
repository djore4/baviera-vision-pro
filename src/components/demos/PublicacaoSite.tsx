import { useState } from 'react';
import { toast } from 'sonner';
import { Globe, Loader2, Check } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { fmtHa, horasDesde, PRAZO_PUBLICACAO_H, type PubPendente } from '@/lib/publicacaoSite';

/* Aviso de preço por publicar no site, na ficha da viatura, com a confirmação
 * (regras e leitura em lib/publicacaoSite.ts). */

const eur0 = (n: number) => n.toLocaleString('pt-PT', { maximumFractionDigits: 0 }) + ' €';

/** Aviso na ficha da viatura: o que mudou, há quanto tempo e (para quem gere os preços) a confirmação. */
export function PublicacaoAviso({ pub, podeConfirmar, onConfirmado }: {
  pub: PubPendente;
  podeConfirmar: boolean;
  onConfirmado: (chassis: string) => void;
}) {
  const [aConfirmar, setAConfirmar] = useState(false);
  const horas = horasDesde(pub.alteradoEm);
  const atrasada = horas >= PRAZO_PUBLICACAO_H;
  const diff = pub.precoSite != null ? pub.preco - pub.precoSite : 0;

  const confirmar = async () => {
    if (!window.confirm(`Confirmas que o anúncio no site já mostra ${eur0(pub.preco)}?`)) return;
    setAConfirmar(true);
    const { error } = await supabase.rpc('demos_confirmar_publicacao', { p_chassis: pub.chassis });
    setAConfirmar(false);
    if (error) {
      toast.error((error as { code?: string }).code === '42501'
        ? 'Sem permissão para confirmar a publicação desta viatura.'
        : `Não foi possível confirmar: ${error.message}`);
      return;
    }
    toast.success('Publicação no site confirmada.');
    onConfirmado(pub.chassis);
  };

  return (
    <div
      role="status" data-testid="publicacao-aviso" data-atrasada={atrasada ? 'sim' : undefined}
      className={`rounded-xl border p-3 text-xs ${atrasada
        ? 'border-red-500/50 bg-red-500/10 text-red-800 dark:text-red-300'
        : 'border-amber-500/50 bg-amber-400/10 text-amber-900 dark:text-amber-200'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-1.5 font-bold uppercase tracking-wide">
            <Globe className="h-3.5 w-3.5" aria-hidden />
            {atrasada ? 'Site desatualizado' : 'Preço por publicar no site'}
          </p>
          <p className="text-sm font-semibold text-foreground">
            {pub.precoSite == null
              ? <>Ainda não publicado · preço a anunciar <strong>{eur0(pub.preco)}</strong></>
              : <>Site: <span className="line-through opacity-70">{eur0(pub.precoSite)}</span> → <strong>{eur0(pub.preco)}</strong>
                  <span className={`ml-1.5 ${diff > 0 ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300'}`}>
                    ({diff > 0 ? '+' : '−'}{eur0(Math.abs(diff))})
                  </span></>}
          </p>
          <p>
            Alterado {fmtHa(horas)}{pub.alteradoPor ? ` por ${pub.alteradoPor}` : ''}
            {pub.precoSite != null && diff < 0 && ' · o site mostra um preço acima do atual: risco de perder contactos.'}
            {pub.precoSite != null && diff > 0 && ' · o site mostra um preço abaixo do atual: risco de o cliente exigir o preço anunciado.'}
          </p>
        </div>
        {podeConfirmar && (
          <button
            type="button" disabled={aConfirmar} onClick={() => void confirmar()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-60"
          >
            {aConfirmar ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Já está atualizado no site
          </button>
        )}
      </div>
    </div>
  );
}
