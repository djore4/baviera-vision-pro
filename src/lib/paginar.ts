/* ── Leitura paginada ─────────────────────────────────────────────────────────
 * O PostgREST devolve no máximo 1000 linhas por pedido (max_rows) e corta o
 * resto em silêncio: um `select('*')` sem `.range()` mostra números errados assim
 * que a tabela passa desse limite. `fetchAll` lê página a página até esgotar e
 * LANÇA o erro em vez de devolver uma lista vazia, para a UI o poder mostrar.
 * A consulta tem de ter uma ordenação estável (`.order('id')`), senão as páginas
 * podem repetir ou saltar linhas.
 * ──────────────────────────────────────────────────────────────────────────── */

export const PAGE_SIZE = 1000;
/** Tecto de segurança (páginas): evita um ciclo infinito se a API ignorar o range. */
const MAX_PAGES = 200;

interface Resposta<T> { data: T[] | null; error: { message: string } | null }

export async function fetchAll<T>(
  pagina: (from: number, to: number) => PromiseLike<Resposta<T>>,
  pageSize: number = PAGE_SIZE,
): Promise<T[]> {
  const out: T[] = [];
  for (let p = 0; p < MAX_PAGES; p++) {
    const from = p * pageSize;
    const { data, error } = await pagina(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
  throw new Error('Demasiadas páginas: a leitura foi interrompida por segurança.');
}
