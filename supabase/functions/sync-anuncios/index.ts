// Edge function sync-anuncios — procura cada demo em caetano.pt (matrícula, depois chassis) e
// guarda em demos_anuncios o link do anúncio, as fotos e o preço anunciado.
// Regras em ../_shared/anuncios-caetano.ts (testadas).
//
//  · Agendado: o pg_cron chama com x-cron-secret (segredo 'sync_anuncios_cron' do Vault,
//    validado por sync_anuncios_cron_ok) e atualiza o parque todo.
//  · Na ficha: { chassis } com a sessão da pessoa atualiza só essa viatura, desde que ela a
//    veja no tab Demos (demos_viaturas()).
//
// A pesquisa por texto do site demora mais de 20 s; a listagem da marca traz as matrículas e
// responde em menos de 1 s. Por isso lê-se a listagem inteira e casa-se aqui.
// Se a leitura do site falhar ou vier incompleta não se grava nada (não apaga anúncios bons).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { casarAnuncio, ordenarFotos, urlAnuncio, type ViaturaSite } from "../_shared/anuncios-caetano.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const API = "https://api.gsci.pt/ds";
// O site recusa (403) clientes sem identificação própria, como o "node" por omissão.
const HEADERS = { "Content-Type": "application/json", companyId: "24", "User-Agent": "demos-sync/1.0" };
const MARCAS = [9749, 1514341]; // BMW, BMW Motorrad (ids do site)
const POR_PAGINA = 100;
/** Pedidos seguidos da mesma viatura dentro deste prazo devolvem o que já está gravado. */
const INTERVALO_MIN_MS = 30_000;

async function lerPagina(pagina: number): Promise<{ viaturas: ViaturaSite[]; total: number; paginas: number }> {
  const r = await fetch(`${API}/search/v2?numberElements=${POR_PAGINA}&page=${pagina}&showReservation=1&related=false&withUrl=false`, {
    method: "POST", headers: HEADERS, body: JSON.stringify({ filters: { brand: MARCAS }, needle: "" }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`O site respondeu ${r.status}.`);
  const j = await r.json();
  const viaturas = j?.data?.searchResult;
  if (!Array.isArray(viaturas)) throw new Error("Resposta inesperada do site.");
  return { viaturas, total: Number(j.pagination?.totalResults) || 0, paginas: Number(j.pagination?.maxPage) || 0 };
}

async function lerSite(tentativas = 2): Promise<ViaturaSite[]> {
  const p1 = await lerPagina(1);
  const resto = await Promise.all(Array.from({ length: Math.max(0, Math.min(p1.paginas, 30) - 1) }, (_, i) => lerPagina(i + 2)));
  const porVin = new Map([p1, ...resto].flatMap((p) => p.viaturas).filter((v) => v?.vin).map((v) => [v.vin, v]));
  // Uma viatura que mude de página a meio da leitura fica em falta: lê-se outra vez, não se dá como retirada.
  if (porVin.size === 0 || porVin.size < p1.total) {
    if (tentativas > 1) return lerSite(tentativas - 1);
    throw new Error(`Listagem do site incompleta (${porVin.size} de ${p1.total}).`);
  }
  return [...porVin.values()];
}

async function lerFotos(vin: string) {
  const r = await fetch(`${API}/vehicle/${encodeURIComponent(vin)}`, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`O site respondeu ${r.status} ao detalhe da viatura.`);
  const im = (await r.json())?.data?.carDetailImage?.staticImages;
  return ordenarFotos([...(im?.externalImages ?? []), ...(im?.internalImages ?? [])]);
}

interface Demo { chassis: string; matricula: string | null }

async function linhaPara(demo: Demo, site: ViaturaSite[]) {
  const agora = new Date().toISOString();
  const c = casarAnuncio(demo, site);
  if (!c) {
    return { chassis: demo.chassis, vin: null, url: null, fotos: [], miniatura: null, preco: null, matricula_site: null, encontrado_por: null, verificado_em: agora };
  }
  const { fotos, miniatura } = await lerFotos(c.viatura.vin);
  return {
    chassis: demo.chassis, vin: c.viatura.vin, url: urlAnuncio(c.viatura), fotos, miniatura,
    preco: c.viatura.pricePvp || null, matricula_site: c.viatura.licensePlate || null, encontrado_por: c.por, verificado_em: agora,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const cronSecret = req.headers.get("x-cron-secret") ?? "";
    if (cronSecret) {
      const { data: ok } = await admin.rpc("sync_anuncios_cron_ok", { p_segredo: cronSecret });
      if (ok !== true) return json({ error: "Não autenticado." }, 401);

      const { data, error } = await admin.from("viaturas").select("chassis, matricula");
      if (error) return json({ error: "Não foi possível ler o parque." }, 500);
      const demos = (data ?? []) as Demo[];
      const site = await lerSite();

      const linhas: Awaited<ReturnType<typeof linhaPara>>[] = [];
      const falhas: string[] = [];
      for (let i = 0; i < demos.length; i += 5) {
        const lote = demos.slice(i, i + 5);
        const res = await Promise.allSettled(lote.map((d) => linhaPara(d, site)));
        res.forEach((r, k) => r.status === "fulfilled" ? linhas.push(r.value) : falhas.push(lote[k].chassis));
      }
      if (linhas.length > 0) {
        const { error: e } = await admin.from("demos_anuncios").upsert(linhas);
        if (e) return json({ error: `Falha ao gravar: ${e.message}` }, 500);
      }
      // Viaturas que saíram do parque (vendidas ou com o chassis corrigido).
      const { data: guardadas } = await admin.from("demos_anuncios").select("chassis");
      const noParque = new Set(demos.map((d) => d.chassis));
      const fora = (guardadas ?? []).map((g: { chassis: string }) => g.chassis).filter((c: string) => !noParque.has(c));
      if (demos.length > 0 && fora.length > 0) await admin.from("demos_anuncios").delete().in("chassis", fora);

      return json({ demos: demos.length, anunciados: linhas.filter((l) => l.url).length, removidos: fora.length, falhas });
    }

    const token = (req.headers.get("Authorization") ?? "").replace(/^bearer\s+/i, "").trim();
    if (!token) return json({ error: "Não autenticado." }, 401);
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: { user }, error: uErr } = await asUser.auth.getUser(token);
    if (uErr || !user) return json({ error: "Não autenticado." }, 401);

    const chassis = (await req.json().catch(() => ({})))?.chassis;
    if (typeof chassis !== "string" || !chassis) return json({ error: "Falta o chassis." }, 400);
    const { data: visiveis, error: vErr } = await asUser.rpc("demos_viaturas").select("chassis, matricula").eq("chassis", chassis);
    if (vErr) return json({ error: "Não foi possível ler a viatura." }, 500);
    const demo = ((visiveis ?? []) as Demo[])[0];
    if (!demo) return json({ error: "Viatura não encontrada." }, 404);

    const { data: atual } = await admin.from("demos_anuncios").select("*").eq("chassis", chassis).maybeSingle();
    if (atual && Date.now() - new Date(atual.verificado_em).getTime() < INTERVALO_MIN_MS) return json({ anuncio: atual });

    let linha;
    try {
      linha = await linhaPara(demo, await lerSite());
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "Falha ao ler o site." }, 502);
    }
    const { data: gravada, error: gErr } = await admin.from("demos_anuncios").upsert(linha).select("*").single();
    if (gErr) return json({ error: `Falha ao gravar: ${gErr.message}` }, 500);
    return json({ anuncio: gravada });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Erro inesperado." }, 500);
  }
});
