// Regras (puras, sem Deno nem rede) para ligar os demos aos anúncios de caetano.pt.
// Usadas pela edge function sync-anuncios e testadas em src/test/anuncios-caetano.test.ts.

/** O que interessa de cada viatura da listagem do site (API pública que o próprio site usa). */
export interface ViaturaSite {
  vin: string;
  brand: string;
  model: string;
  version: string;
  licensePlate: string | null;
  pricePvp: number | null;
}

export interface FotoSite { url: string; urlThumbnail?: string | null; main?: boolean; priority?: number }

const compacta = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export type Casamento = { viatura: ViaturaSite; por: "matricula" | "chassis" } | null;

/**
 * Procura o anúncio pela matrícula e, se não der, pelo chassis (o parque guarda o VIN ou só os
 * últimos 7): o site tem matrículas mal escritas ou em falta. Uma matrícula igual com outro
 * chassis é recusada, e um resultado ambíguo também: mais vale sem fotos do que com as de outro carro.
 */
export function casarAnuncio(demo: { matricula: string | null; chassis: string }, site: ViaturaSite[]): Casamento {
  const ch = compacta(demo.chassis);
  const chassisServe = ch.length >= 7;
  const mesmoChassis = (v: ViaturaSite) => compacta(v.vin).endsWith(ch);

  const mat = compacta(demo.matricula);
  if (mat.length === 6) {
    const r = site.filter((v) => compacta(v.licensePlate) === mat && (!chassisServe || mesmoChassis(v)));
    if (r.length === 1) return { viatura: r[0], por: "matricula" };
  }
  if (chassisServe) {
    const r = site.filter(mesmoChassis);
    if (r.length === 1) return { viatura: r[0], por: "chassis" };
  }
  return null;
}

/** Endereço do anúncio, construído como o site o constrói: marca-modelo-versão-vin. */
export function urlAnuncio(v: Pick<ViaturaSite, "brand" | "model" | "version" | "vin">): string {
  const slug = (s: string) =>
    (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\s-]/g, "")
      .replace(/[\s-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  const partes = [slug(v.brand), slug(v.model), slug(v.version), v.vin.toLowerCase()];
  return `https://caetano.pt/pesquisa/${partes.join("-")}/`;
}

/** Fotos por ordem do site (a principal primeiro), sem repetidas e só https. */
export function ordenarFotos(fotos: FotoSite[]): { fotos: string[]; miniatura: string | null } {
  const ok = fotos.filter((f) => typeof f?.url === "string" && f.url.startsWith("https://"))
    .sort((a, b) => Number(b.main ?? false) - Number(a.main ?? false) || (a.priority ?? 999) - (b.priority ?? 999));
  const mini = ok[0]?.urlThumbnail;
  return {
    fotos: [...new Set(ok.map((f) => f.url))],
    miniatura: mini?.startsWith("https://") ? mini : ok[0]?.url ?? null,
  };
}
