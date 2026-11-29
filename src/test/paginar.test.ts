import { describe, it, expect } from 'vitest';
import { fetchAll } from '@/lib/paginar';

const tabela = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
const fonte = (rows: { id: number }[], falhaNaPagina?: number) => {
  const chamadas: [number, number][] = [];
  const pagina = async (from: number, to: number) => {
    chamadas.push([from, to]);
    if (falhaNaPagina !== undefined && from / 1000 === falhaNaPagina) return { data: null, error: { message: 'boom' } };
    return { data: rows.slice(from, to + 1), error: null };
  };
  return { pagina, chamadas };
};

describe('fetchAll', () => {
  it('lê tudo quando a tabela passa as 1000 linhas do servidor (o caso que cortava em silêncio)', async () => {
    const { pagina, chamadas } = fonte(tabela(2500));
    const out = await fetchAll(pagina);
    expect(out).toHaveLength(2500);
    expect(out[2499].id).toBe(2499);
    expect(chamadas).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it('com um múltiplo exato do tamanho da página faz um pedido final vazio e não repete linhas', async () => {
    const { pagina, chamadas } = fonte(tabela(2000));
    expect(await fetchAll(pagina)).toHaveLength(2000);
    expect(chamadas).toHaveLength(3);
  });
  it('tabela pequena ou vazia: um só pedido', async () => {
    expect(await fetchAll(fonte(tabela(3)).pagina)).toHaveLength(3);
    expect(await fetchAll(fonte([]).pagina)).toEqual([]);
  });
  it('lança o erro (nunca devolve uma lista parcial como se fosse completa)', async () => {
    await expect(fetchAll(fonte(tabela(2500), 1).pagina)).rejects.toThrow('boom');
  });
});
