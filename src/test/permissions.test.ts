import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import {
  getMyAccessExceptions, getAppCapabilities, SUB_PERMISSIONS, TABS, PERMISSION_TABS, ARCHIVED_TAB_KEYS,
  tabsPerdidosAoMudarEquipa, avisoMudancaEquipa, type AppRole,
} from '@/lib/permissions';

beforeEach(() => { rpc.mockReset(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

describe('getMyAccessExceptions', () => {
  it('lê as exceções do utilizador atual da base de dados', async () => {
    rpc.mockResolvedValue({ data: { stock: 'edit', funil: 'view' }, error: null });
    expect(await getMyAccessExceptions()).toEqual({ stock: 'edit', funil: 'view' });
    expect(rpc).toHaveBeenCalledWith('my_access_exceptions');
  });

  it('ignora níveis inválidos: nunca eleva acesso por engano', async () => {
    rpc.mockResolvedValue({ data: { stock: 'edit', x: 'admin', y: 'none', z: 1 }, error: null });
    expect(await getMyAccessExceptions()).toEqual({ stock: 'edit' });
  });

  it('sem exceções (null/{}) devolve {}', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await getMyAccessExceptions()).toEqual({});
  });

  it('erro que não é "função em falta" → {} e aviso, sem rebentar (nunca eleva acesso)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    expect(await getMyAccessExceptions('tiago.santos@caetano.pt')).toEqual({});
    expect(console.warn).toHaveBeenCalled();
  });

  describe('função em falta (migração por aplicar)', () => {
    const MISSING = { code: 'PGRST202', message: 'Could not find the function' };

    it('usa a cópia legada do config, para ninguém perder a edição entre o deploy e a migração', async () => {
      rpc.mockResolvedValue({ data: null, error: MISSING });
      expect(await getMyAccessExceptions('tiago.santos@caetano.pt')).toEqual({ stock: 'edit' });
      expect(await getMyAccessExceptions('Tiago.Santos@Caetano.pt')).toEqual({ stock: 'edit' });   // sem distinguir maiúsculas
    });

    it('quem não tem exceção legada, ou sem email, não ganha nada', async () => {
      rpc.mockResolvedValue({ data: null, error: MISSING });
      expect(await getMyAccessExceptions('outro@caetano.pt')).toEqual({});
      expect(await getMyAccessExceptions(null)).toEqual({});
      expect(await getMyAccessExceptions()).toEqual({});
    });

    it('com a função presente, a cópia legada é ignorada', async () => {
      rpc.mockResolvedValue({ data: {}, error: null });
      expect(await getMyAccessExceptions('tiago.santos@caetano.pt')).toEqual({});
    });
  });
});

describe('permissões finas (SUB_PERMISSIONS)', () => {
  it('cada uma pertence a um tab que existe e tem a chave "<tab>:<ação>"', () => {
    expect(SUB_PERMISSIONS.length).toBeGreaterThan(0);
    for (const sp of SUB_PERMISSIONS) {
      expect(TABS.some(t => t.key === sp.parent)).toBe(true);
      expect(sp.key.startsWith(`${sp.parent}:`)).toBe(true);
      expect(sp.label).toBeTruthy();
    }
  });

  it('não colidem com chaves de tabs nem entre si', () => {
    const keys = SUB_PERMISSIONS.map(sp => sp.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(PERMISSION_TABS.some(t => t.key === k)).toBe(false);
  });

  it('as Multas estão em Vendas VN, atribuíveis na matriz e fora do Arquivo', () => {
    const multas = TABS.find(t => t.key === 'multas');
    expect(multas?.area).toBe('vn');
    expect(multas?.adminOnly).toBeFalsy();
    expect(ARCHIVED_TAB_KEYS).not.toContain('multas');
    expect(PERMISSION_TABS.some(t => t.key === 'multas')).toBe(true);
  });

  it('o Diário está arquivado: fora da matriz, só admin, no Arquivo', () => {
    const diario = TABS.find(t => t.key === 'prospecao');
    expect(diario?.adminOnly).toBe(true);
    expect(diario?.area).toBe('admin');
    expect(PERMISSION_TABS.some(t => t.key === 'prospecao')).toBe(false);
  });

  it('cada uma depende de uma capacidade que existe, para só aparecer com a migração aplicada', () => {
    const known = ['lavagemGranular', 'eotGranular', 'eotResponsaveis', 'viaturasLocal', 'demosPrecos', 'demosReservas'];
    for (const sp of SUB_PERMISSIONS) expect(known).toContain(sp.capability);
  });

  it('o End-of-Term tem as permissões "todos" e "local", ligadas às suas capacidades', () => {
    const eot = SUB_PERMISSIONS.filter(sp => sp.parent === 'end-of-term');
    expect(eot.map(sp => sp.key)).toEqual(['end-of-term:todos', 'end-of-term:local']);
    expect(eot.map(sp => sp.capability)).toEqual(['eotGranular', 'eotResponsaveis']);
  });

  it('Demos tem a permissão de inserir viaturas do seu local', () => {
    const v = SUB_PERMISSIONS.filter(sp => sp.parent === 'demos');
    expect(v.map(sp => sp.key)).toEqual(['demos:inserir-viaturas', 'demos:precos', 'demos:reservar']);
    expect(v.map(sp => sp.capability)).toEqual(['viaturasLocal', 'demosPrecos', 'demosReservas']);
  });

  it('a Lavagem tem as quatro ações que a RLS conhece', () => {
    const lav = SUB_PERMISSIONS.filter(sp => sp.parent === 'lavagem').map(sp => sp.key).sort();
    expect(lav).toEqual(['lavagem:iniciar', 'lavagem:qualidade', 'lavagem:reagendar', 'lavagem:registos']);
  });
});

describe('getAppCapabilities', () => {
  it('lê as capacidades da base de dados', async () => {
    rpc.mockResolvedValue({ data: { lavagem_granular: true }, error: null });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: true, eotGranular: false, eotResponsaveis: false, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
    expect(rpc).toHaveBeenCalledWith('app_capabilities');
  });

  it('lê cada capacidade por separado', async () => {
    rpc.mockResolvedValue({ data: { lavagem_granular: true, eot_granular: true }, error: null });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: true, eotGranular: true, eotResponsaveis: false, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
    rpc.mockResolvedValue({ data: { eot_granular: true }, error: null });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: false, eotGranular: true, eotResponsaveis: false, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
    rpc.mockResolvedValue({ data: { eot_responsaveis: true }, error: null });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: false, eotGranular: false, eotResponsaveis: true, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
  });

  it('sem a função (migração por aplicar) ou com erro: nenhuma capacidade', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'missing' } });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: false, eotGranular: false, eotResponsaveis: false, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
  });

  it('só um true explícito conta', async () => {
    rpc.mockResolvedValue({ data: { lavagem_granular: 'true' }, error: null });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: false, eotGranular: false, eotResponsaveis: false, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await getAppCapabilities()).toEqual({ lavagemGranular: false, eotGranular: false, eotResponsaveis: false, viaturasLocal: false, demosPrecos: false, demosGestao: false, demosReservas: false });
  });
});

describe('Agenda como vista do tab Demos', () => {
  it('não tem item próprio no menu; o Demos aparece a quem vê o parque ou só a agenda', async () => {
    const { TABS, veNoMenu, navTabOf, PERMISSION_TABS } = await import('@/lib/permissions');
    const demos = TABS.find(t => t.key === 'demos')!;
    const agenda = TABS.find(t => t.key === 'agenda')!;
    const so = (...k: string[]) => (key: string) => k.includes(key);
    expect(veNoMenu(agenda, so('agenda'))).toBe(false);
    expect(veNoMenu(demos, so('agenda'))).toBe(true);
    expect(veNoMenu(demos, so('demos'))).toBe(true);
    expect(veNoMenu(demos, so('retails'))).toBe(false);
    expect(navTabOf(agenda).key).toBe('demos');
    expect(PERMISSION_TABS.some(t => t.key === 'agenda')).toBe(true); // continua na matriz
  });
});

describe('Negócios substitui WIP, Produção e Carteira', () => {
  it('o Negócios está aberto (não é só de admin) e vem logo a seguir ao Diário, antes do Funil', () => {
    const negocio = TABS.find(t => t.key === 'negocio');
    expect(negocio?.label).toBe('Negócios');
    expect(negocio?.adminOnly).toBeFalsy();
    expect(PERMISSION_TABS.some(t => t.key === 'negocio')).toBe(true);
    const vn = TABS.filter(t => t.area === 'vn' && !ARCHIVED_TAB_KEYS.includes(t.key)).map(t => t.key);
    // Sem os tabs só de administrador (o protótipo do Cockpit fica entre os dois).
    const atribuiveis = vn.filter(k => PERMISSION_TABS.some(t => t.key === k));
    expect(atribuiveis.slice(0, 3)).toEqual(['painel', 'negocio', 'funil']);
  });

  it('o Funil é um sub-tab do Negócios: sem item próprio no menu, com permissão própria na matriz', async () => {
    const { veNoMenu, navTabOf } = await import('@/lib/permissions');
    const funil = TABS.find(t => t.key === 'funil')!;
    const negocio = TABS.find(t => t.key === 'negocio')!;
    expect(funil.path).toBe('/negocio/funil');
    expect(navTabOf(funil).key).toBe('negocio');
    expect(veNoMenu(funil, () => true)).toBe(false);
    expect(veNoMenu(negocio, k => k === 'funil')).toBe(true); // só o Funil: o item Negócios aparece
    expect(PERMISSION_TABS.some(t => t.key === 'funil')).toBe(true);
  });

  it('WIP, Produção e Carteira ficam no Arquivo e fora da matriz', () => {
    for (const k of ['retails', 'producao', 'carteira']) {
      expect(ARCHIVED_TAB_KEYS).toContain(k);
      expect(PERMISSION_TABS.some(t => t.key === k)).toBe(false);
    }
  });
});

describe('tabsPerdidosAoMudarEquipa', () => {
  const role = {
    name: 'Chefe de Vendas', is_admin: false,
    permissions_matriz: {
      Aveiro: { 'BMW VU': { wip: 'edit', stock: 'edit', produto: 'view' }, _: { produto: 'view' } },
    },
  } as AppRole;

  it('lista os tabs que a conta deixa de abrir ao sair da equipa', () => {
    const perdidos = tabsPerdidosAoMudarEquipa(role, ['Aveiro'], 'BMW VU', null).map(t => t.key);
    expect(perdidos).toEqual(expect.arrayContaining(['wip', 'stock']));
    expect(perdidos).not.toContain('produto');
    expect(avisoMudancaEquipa('Tiago', tabsPerdidosAoMudarEquipa(role, ['Aveiro'], 'BMW VU', null), null)).toContain('WIP (VU)');
  });

  it('não avisa quando não perde nada nem para administradores', () => {
    expect(tabsPerdidosAoMudarEquipa(role, ['Aveiro'], null, 'BMW VU')).toEqual([]);
    expect(tabsPerdidosAoMudarEquipa({ ...role, is_admin: true }, ['Aveiro'], 'BMW VU', null)).toEqual([]);
    expect(avisoMudancaEquipa('X', [], null)).toBeNull();
  });
});
