import { describe, expect, it, vi, afterEach } from 'vitest';
import { REGRAS, type AlertaGrupo, type AlertaItem } from '@/lib/painel';
import { itensParaWidget, publicarNoWidget, resumoParaWidget } from '@/lib/widget-diario';

const item = (id: string, severidade: AlertaItem['severidade'], dias: number | null, extra: Partial<AlertaItem> = {}): AlertaItem =>
  ({ id, regra: 'parque-sem-matricula', severidade, titulo: `Viatura ${id}`, detalhe: '', resp: 'AB', dias, ...extra });

const grupos: AlertaGrupo[] = [
  { regra: REGRAS['parque-sem-matricula'], urgentes: 1, itens: [item('a', 'media', 10), item('b', 'alta', 2)] },
  { regra: REGRAS['financiamento-bmw'], urgentes: 0, itens: [item('c', 'info', 99)] },
  { regra: REGRAS['entrega-fim-mes'], urgentes: 0, itens: [item('d', 'media', 20, { chip: 'faltam 3 d' }), item('e', 'media', null)] },
];

describe('widget do Diário', () => {
  afterEach(() => { delete window.CaetanoWidget; });

  it('lista as pendências por urgência, sem avisos, até 3', () => {
    const itens = itensParaWidget(grupos);
    expect(itens.map(i => i.titulo)).toEqual(['Viatura b', 'Viatura d', 'Viatura a']);
    expect(itens[0]).toMatchObject({ chip: '2 d', detalhe: REGRAS['parque-sem-matricula'].titulo, severidade: 'alta' });
    expect(itens[1].chip).toBe('faltam 3 d');
  });

  it('conta urgentes, pendentes (sem avisos), mensagens e entregas de hoje', () => {
    const r = resumoParaWidget({
      saudacao: 'Bom dia', nome: 'Ana', vista: 'Os meus (AB)', grupos,
      mensagens: [{ id: '1' }, { id: '2' }] as never,
      resumo: { negociosHoje: 0, entregasHoje: 4, matriculasHoje: 0, emParque: 0, carteira: 0 },
      agora: new Date('2026-12-20T10:00:00Z'),
    });
    expect(r).toMatchObject({ estado: 'ok', urgentes: 1, pendentes: 4, mensagens: 2, entregasHoje: 4, atualizadoEm: '2026-12-20T10:00:00.000Z' });
  });

  it('só publica dentro da app Android', () => {
    expect(publicarNoWidget({ v: 1, estado: 'sem-acesso' })).toBe(false);
    const publicar = vi.fn();
    window.CaetanoWidget = { publicar };
    expect(publicarNoWidget({ v: 1, estado: 'sem-acesso' })).toBe(true);
    expect(JSON.parse(publicar.mock.calls[0][0])).toEqual({ v: 1, estado: 'sem-acesso' });
  });
});
