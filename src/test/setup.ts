import "@testing-library/jest-dom";
import { afterAll, afterEach } from "vitest";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

/* Os testes não vão à rede. O .env (com o Supabase real) está no repositório: um
 * carregamento que um teste se esqueça de mockar ia à base de dados de produção e
 * deixava o teste à mercê da latência da CI (foi o caso do Painel e de leads_cme).
 * Um fetch não mockado é rejeitado e faz falhar o teste, com o URL, mesmo que a
 * aplicação engula o erro (`.catch(() => null)`). Quem precisa de fetch faz
 * vi.stubGlobal('fetch', ...) ou mocka o módulo que o usa. */
const pedidosNaoMockados: string[] = [];
const urlDe = (input: RequestInfo | URL) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const pedido = `${init?.method ?? (input instanceof Request ? input.method : "GET")} ${urlDe(input).split("?")[0]}`;
  pedidosNaoMockados.push(pedido);
  return Promise.reject(new Error(`fetch não mockado num teste: ${pedido}`));
}) as typeof fetch;

const verificarRede = () => {
  if (pedidosNaoMockados.length === 0) return;
  const lista = [...new Set(pedidosNaoMockados.splice(0))].join("\n  ");
  throw new Error(`O teste fez pedidos de rede reais (mocka o módulo ou o fetch):\n  ${lista}`);
};
afterEach(verificarRede);
// Pedidos que só saem depois do último teste do ficheiro (efeitos assíncronos).
afterAll(verificarRede);
