import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import {
  FILTRO_INICIAL, acaoFormVazio, diasEntre, faltaEvidencia, filtrar, isAtrasada, isParada, kpis, linhaDeForm, ordenar,
  parseEuro, porPessoa, seriesAuditorias, validarAcao, validarAuditoria, auditoriaFormVazio, type Acao, type Auditoria,
} from '@/lib/qualidade';
import { ADMIN_ONLY_TAB_KEYS, ARCHIVED_TAB_KEYS, PERMISSION_TABS, TABS } from '@/lib/permissions';

const HOJE = '2026-12-19';

const mk = (id: string, over: Partial<Acao> = {}): Acao => ({
  id, titulo: `Ação ${id}`, descricao: null, tema: 'outro', origem: 'pedido_interno', local: 'Aveiro', marca: null,
  responsavel: 'Ana', gestora: 'Gestora A', prazo: null, estado: 'aberta', prioridade: 'normal', evidencia_exigida: false,
  evidencia_url: null, custo: null, auditoria_id: null, ocorrencia_id: null, fechada_em: null,
  ultimo_ponto_em: '2026-12-18T10:00:00Z', criada_por: null, created_at: '2026-12-01T10:00:00Z', updated_at: '', ...over,
});

describe('tab Qualidade: acesso', () => {
  it('está na secção Transversal e na matriz (nenhuma função o tem à partida: só admin)', () => {
    expect(TABS.find(t => t.key === 'qualidade')).toMatchObject({ area: 'apv', path: '/qualidade', label: 'Qualidade' });
    expect(ADMIN_ONLY_TAB_KEYS).not.toContain('qualidade');
    expect(ARCHIVED_TAB_KEYS).not.toContain('qualidade');
    expect(PERMISSION_TABS.some(t => t.key === 'qualidade')).toBe(true);
  });
});

describe('datas e estados', () => {
  it('diasEntre conta dias inteiros', () => {
    expect(diasEntre('2026-12-01', '2026-12-19')).toBe(18);
    expect(diasEntre('2026-12-19', '2026-12-19')).toBe(0);
  });

  it('atrasada: ativa com prazo antes de hoje', () => {
    expect(isAtrasada(mk('a', { prazo: '2026-12-18' }), HOJE)).toBe(true);
    expect(isAtrasada(mk('a', { prazo: HOJE }), HOJE)).toBe(false);
    expect(isAtrasada(mk('a', { prazo: '2026-12-01', estado: 'fechada' }), HOJE)).toBe(false);
    expect(isAtrasada(mk('a'), HOJE)).toBe(false);
  });

  it('parada: ativa sem ponto de situação há mais de 7 dias', () => {
    expect(isParada(mk('a', { ultimo_ponto_em: '2026-12-10T12:00:00Z' }), HOJE)).toBe(true);
    expect(isParada(mk('a', { ultimo_ponto_em: '2026-12-12T12:00:00Z' }), HOJE)).toBe(false);
    expect(isParada(mk('a', { ultimo_ponto_em: '2026-11-01T12:00:00Z', estado: 'cancelada' }), HOJE)).toBe(false);
  });

  it('falta evidência só quando é exigida e não há ligação', () => {
    expect(faltaEvidencia(mk('a', { evidencia_exigida: true }))).toBe(true);
    expect(faltaEvidencia(mk('a', { evidencia_exigida: true, evidencia_url: 'https://x' }))).toBe(false);
    expect(faltaEvidencia(mk('a'))).toBe(false);
  });
});

describe('kpis, ordem e filtros', () => {
  const lista = [
    mk('1', { prazo: '2026-12-01' }),                                        // atrasada
    mk('2', { ultimo_ponto_em: '2026-12-01T09:00:00Z', prioridade: 'alta' }), // parada
    mk('3', { prioridade: 'urgente', responsavel: 'Rui' }),
    mk('4', { estado: 'fechada', fechada_em: '2026-12-05' }),
    mk('5', { estado: 'fechada', fechada_em: '2026-11-28' }),
  ];

  it('conta abertas, atrasadas, paradas e fechadas no mês', () => {
    expect(kpis(lista, HOJE)).toEqual({ abertas: 3, atrasadas: 1, paradas: 1, fechadasMes: 1 });
  });

  it('ordena atrasadas, depois paradas, depois por prioridade', () => {
    expect(ordenar(lista.slice(0, 3), HOJE).map(a => a.id)).toEqual(['1', '2', '3']);
  });

  it('por omissão mostra só as ativas; filtra por responsável, foco e pesquisa sem acentos', () => {
    expect(filtrar(lista, FILTRO_INICIAL, HOJE).map(a => a.id)).toEqual(['1', '2', '3']);
    expect(filtrar(lista, { ...FILTRO_INICIAL, responsavel: 'Rui' }, HOJE).map(a => a.id)).toEqual(['3']);
    expect(filtrar(lista, { ...FILTRO_INICIAL, foco: 'paradas' }, HOJE).map(a => a.id)).toEqual(['2']);
    expect(filtrar(lista, { ...FILTRO_INICIAL, estado: 'all', q: 'acao 4' }, HOJE).map(a => a.id)).toEqual(['4']);
  });

  it('supervisão: quem mais atrasa primeiro', () => {
    const r = porPessoa(lista, 'responsavel', HOJE);
    expect(r[0]).toMatchObject({ nome: 'Ana', ativas: 2, atrasadas: 1, paradas: 1 });
    expect(r[1]).toMatchObject({ nome: 'Rui', ativas: 1, atrasadas: 0 });
  });
});

describe('formulários', () => {
  it('exige título e responsável', () => {
    expect(validarAcao(acaoFormVazio())).toMatch(/título/);
    expect(validarAcao(acaoFormVazio({ titulo: 'X' }))).toMatch(/responsável/);
    expect(validarAcao(acaoFormVazio({ titulo: 'X', responsavel: 'Ana' }))).toBeNull();
  });

  it('não fecha sem evidência quando a marca a exige', () => {
    const f = acaoFormVazio({ titulo: 'X', responsavel: 'Ana', estado: 'fechada', evidencia_exigida: true });
    expect(validarAcao(f)).toMatch(/evidência/);
    expect(validarAcao({ ...f, evidencia_url: 'https://sharepoint/x' })).toBeNull();
    expect(validarAcao({ ...f, evidencia_url: 'pasta local' })).toMatch(/ligação/);
  });

  it('custo em euros à portuguesa', () => {
    expect(parseEuro('1.215,50 €')).toBe(1215.5);
    expect(parseEuro('215')).toBe(215);
    expect(parseEuro('')).toBeNull();
    expect(Number.isNaN(parseEuro('abc') as number)).toBe(true);
  });

  it('linhaDeForm limpa vazios para null', () => {
    const l = linhaDeForm(acaoFormVazio({ titulo: ' X ', responsavel: 'Ana', custo: '10' }));
    expect(l).toMatchObject({ titulo: 'X', descricao: null, marca: null, prazo: null, custo: 10, auditoria_id: null, ocorrencia_id: null });
  });

  it('auditoria: equipa obrigatória e resultado entre 0 e 100', () => {
    expect(validarAuditoria(auditoriaFormVazio(HOJE))).toMatch(/equipa/);
    expect(validarAuditoria({ ...auditoriaFormVazio(HOJE), equipa: 'Equipa A', resultado: '120' })).toMatch(/percentagem/);
    expect(validarAuditoria({ ...auditoriaFormVazio(HOJE), equipa: 'Equipa A', resultado: '83,5' })).toBeNull();
  });
});

describe('seriesAuditorias', () => {
  it('agrupa por equipa e tipo e ordena por data', () => {
    const a = (id: string, data: string, resultado: number | null, equipa = 'Equipa A'): Auditoria =>
      ({ id, data, tipo: 'kaizen_n1', equipa, local: null, resultado, maturidade: null, obs: null, criada_por: null, created_at: '', updated_at: '' });
    const s = seriesAuditorias([a('1', '2026-12-02', 70), a('2', '2026-09-08', 75), a('3', '2026-11-03', null, 'Equipa B')]);
    expect(s).toHaveLength(1);
    expect(s[0].chave).toBe('Equipa A · Kaizen N1');
    expect(s[0].pontos.map(p => p.resultado)).toEqual([75, 70]);
  });
});

describe('isDeInstalacoes', () => {
  it('tema Instalações ou ligada a uma ocorrência', async () => {
    const { isDeInstalacoes } = await import('@/lib/qualidade');
    expect(isDeInstalacoes({ tema: 'instalacoes', ocorrencia_id: null })).toBe(true);
    expect(isDeInstalacoes({ tema: 'kaizen', ocorrencia_id: 'x' })).toBe(true);
    expect(isDeInstalacoes({ tema: 'kaizen', ocorrencia_id: null })).toBe(false);
  });
});
