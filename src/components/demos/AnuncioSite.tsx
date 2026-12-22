import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, ExternalLink, Globe, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { atualizarAnuncio, precisaAtualizar, type Anuncio } from '@/lib/anunciosSite';
import { formatMatricula, matriculaCompacta } from '@/lib/viaturaFormat';

/* Anúncio da viatura em caetano.pt, na ficha: link, fotos e preço anunciado. Ao abrir a ficha
 * consulta o site (se a última consulta não for recente); o botão força a consulta. */

const eur0 = (n: number) => n.toLocaleString('pt-PT', { maximumFractionDigits: 0 }) + ' €';
const MINIATURAS = 6;

export function AnuncioSite({ chassis, anuncio, preco, matricula, onAtualizado }: {
  chassis: string;
  anuncio?: Anuncio;
  /** PVP Final na plataforma, para comparar com o do site. */
  preco: number;
  matricula: string | null;
  onAtualizado: (a: Anuncio) => void;
}) {
  const [aConsultar, setAConsultar] = useState(false);
  const [aberta, setAberta] = useState<number | null>(null);

  const consultar = useCallback(async (manual: boolean) => {
    setAConsultar(true);
    try {
      const a = await atualizarAnuncio(chassis);
      onAtualizado(a);
      if (manual) toast.success(a.url ? 'Anúncio atualizado.' : 'Esta viatura não está anunciada no site.');
    } catch (e) {
      // A consulta automática falha em silêncio: fica o que já estava gravado.
      if (manual) toast.error((e as Error).message);
    } finally {
      setAConsultar(false);
    }
  }, [chassis, onAtualizado]);

  const consultado = useRef<string | null>(null);
  useEffect(() => {
    if (consultado.current === chassis) return;
    consultado.current = chassis;
    if (precisaAtualizar(anuncio)) void consultar(false);
  }, [chassis, anuncio, consultar]);

  const fotos = anuncio?.fotos ?? [];
  const diff = anuncio?.preco && preco > 0 ? Math.round(anuncio.preco - preco) : 0;
  const matSite = anuncio?.matriculaSite;
  const matDiferente = !!matSite && !!matricula && matriculaCompacta(matSite) !== matriculaCompacta(matricula);
  const mudar = (d: number) => setAberta(i => (i == null ? i : (i + d + fotos.length) % fotos.length));

  return (
    <section aria-label="Anúncio no site" className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-bold uppercase tracking-wide">
          <Globe className="h-3.5 w-3.5" aria-hidden />Anúncio em caetano.pt
        </p>
        <div className="flex items-center gap-1.5">
          {anuncio?.url && (
            <a
              href={anuncio.url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-semibold hover:bg-muted"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />Ver anúncio
            </a>
          )}
          <button
            type="button" disabled={aConsultar} onClick={() => void consultar(true)}
            title="Procurar agora no site"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-semibold hover:bg-muted disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${aConsultar ? 'animate-spin' : ''}`} aria-hidden />
            {aConsultar ? 'A consultar…' : 'Atualizar'}
          </button>
        </div>
      </div>

      {!anuncio?.url && (
        <p className="text-muted-foreground">
          {anuncio ? 'Esta viatura não foi encontrada no site.' : aConsultar ? 'A procurar a viatura no site…' : 'Ainda não procurada no site.'}
        </p>
      )}

      {fotos.length > 0 && (
        <div className="grid grid-cols-6 gap-1.5">
          {fotos.slice(0, MINIATURAS).map((f, i) => {
            const resto = i === MINIATURAS - 1 ? fotos.length - MINIATURAS : 0;
            return (
              <button
                key={f} type="button" onClick={() => setAberta(i)} aria-label={`Abrir foto ${i + 1} de ${fotos.length}`}
                className="relative aspect-[4/3] overflow-hidden rounded-md border border-border bg-muted"
              >
                <img src={i === 0 ? anuncio?.miniatura ?? f : f} alt="" loading="lazy" className="h-full w-full object-cover" />
                {resto > 0 && <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-sm font-bold text-white">+{resto}</span>}
              </button>
            );
          })}
        </div>
      )}

      {anuncio?.url && anuncio.preco != null && (
        <p>
          Preço no site: <strong>{eur0(anuncio.preco)}</strong>
          {diff !== 0 && (
            <span className="ml-1.5 font-semibold text-red-700 dark:text-red-400">
              {eur0(Math.abs(diff))} {diff > 0 ? 'acima' : 'abaixo'} do PVP Final da plataforma
            </span>
          )}
        </p>
      )}
      {matDiferente && (
        <p className="font-semibold text-amber-800 dark:text-amber-300">
          O anúncio tem a matrícula {formatMatricula(matSite)}; encontrado pelo chassis.
        </p>
      )}
      {anuncio && (
        <p className="text-[11px] text-muted-foreground">
          Verificado em {new Date(anuncio.verificadoEm).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}
        </p>
      )}

      <Dialog open={aberta != null} onOpenChange={o => { if (!o) setAberta(null); }}>
        <DialogContent
          className="max-w-5xl gap-0 border-0 bg-black p-0 text-white"
          onClick={e => e.stopPropagation()}
          onKeyDown={e => { if (e.key === 'ArrowRight') mudar(1); if (e.key === 'ArrowLeft') mudar(-1); }}
        >
          <DialogTitle className="sr-only">Fotos do anúncio</DialogTitle>
          <DialogDescription className="sr-only">Usa as setas para mudar de foto.</DialogDescription>
          {aberta != null && fotos[aberta] && (
            <>
              <img src={fotos[aberta]} alt={`Foto ${aberta + 1} de ${fotos.length}`} className="max-h-[80vh] w-full object-contain" />
              <div className="flex items-center justify-between p-2">
                <button type="button" onClick={() => mudar(-1)} aria-label="Foto anterior" className="rounded-full p-2 hover:bg-white/15"><ChevronLeft className="h-6 w-6" /></button>
                <span className="text-xs tabular-nums">{aberta + 1} / {fotos.length}</span>
                <button type="button" onClick={() => mudar(1)} aria-label="Foto seguinte" className="rounded-full p-2 hover:bg-white/15"><ChevronRight className="h-6 w-6" /></button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
