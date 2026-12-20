import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ControlRecord } from '@/types/data';
import type { Notification } from '@/lib/notifications';

const hoje = new Date();
const dia = (atras: number) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - atras);
const rec = (over: Partial<ControlRecord>): ControlRecord => ({
  id: `id-${Math.random().toString(36).slice(2)}`, status: 'Carteira', neg: dia(1), mes1: '2027/01', resp: 'JD',
  cliente: 'Cliente', type: 'VN', biz: 'B1', enc: '', chas: 'WBA0001', mat: '', model: 'X1', version: '20e',
  gar: '', qor: 0, xev: 0, bev: 0, mPerf: 0, csc: 0, ret: 0, fin: 'FS', week198: '', dmat: null, date298: null,
  dfat: null, obs: '', matPedidaEm: null, ...over,
});

let CONTROL: ControlRecord[] = [];
let NOTIFS: Notification[] = [];
let ADMIN = false;
let ROLE: string | null = null;
let USERS: Array<Record<string, unknown>> = [];
let SEGUROS: unknown[] = [];
let VENDIDAS: unknown[] = [];
let PARQUE: unknown[] = [];
const openEditor = vi.fn();
const createNotification = vi.fn(async () => ({}));
const darBaixa = vi.fn(async () => {});
const registarBizagi = vi.fn(async () => {});
const registarEntrega = vi.fn(async () => {});
const pedirAprovacao = vi.fn(async () => {});
const decidirPedido = vi.fn(async () => {});
const apagarParaMim = vi.fn(async () => {});
let PEDIDOS: Array<Record<string, unknown>> = [];

vi.mock('@/App', () => ({ useAuth: () => ({ session: { user: { email: 'ana@x.pt' } } }) }));
vi.mock('@/contexts/DataContext', () => ({ useData: () => ({ data: { control: CONTROL }, refresh: async () => {} }) }));
vi.mock('@/contexts/PermissionsContext', () => ({
  usePermissions: () => ({
    isAdmin: ADMIN, canView: () => true, canEdit: () => true, roleName: ROLE, allUsers: USERS,
    me: { nome: 'Ana Maria Costa' }, effectiveEmail: 'ana@x.pt',
  }),
}));
vi.mock('@/components/RecordEditor', () => ({ useRecordEditor: () => ({ openEditor }) }));
vi.mock('@/lib/lead-time-entrega', async (orig) => ({
  ...(await orig<typeof import('@/lib/lead-time-entrega')>()),
  carregarEntradasParque: vi.fn(async () => new Map()),
}));
vi.mock('@/lib/painel', async (orig) => ({
  ...(await orig<typeof import('@/lib/painel')>()),
  carregarEventosPainel: vi.fn(async () => []),
  carregarBaixas: vi.fn(async () => []),
  darBaixa: (...a: unknown[]) => darBaixa(...(a as [])),
  registarBizagi: (...a: unknown[]) => registarBizagi(...(a as [])),
  registarEntrega: (...a: unknown[]) => registarEntrega(...(a as [])),
  pedirAprovacao: (...a: unknown[]) => pedirAprovacao(...(a as [])),
  decidirPedido: (...a: unknown[]) => decidirPedido(...(a as [])),
  carregarPedidos: vi.fn(async () => PEDIDOS),
}));
vi.mock('@/lib/notifications', async (orig) => ({
  ...(await orig<typeof import('@/lib/notifications')>()),
  listNotifications: vi.fn(async () => NOTIFS),
  createNotification: (...a: unknown[]) => createNotification(...(a as [])),
  deleteNotification: vi.fn(async () => {}),
  apagarParaMim: (...a: unknown[]) => apagarParaMim(...(a as [])),
}));
const criarLembrete = vi.fn(async () => {});
let LEMBRETES: Array<Record<string, unknown>> = [];
vi.mock('@/lib/lembretes', async (orig) => ({
  ...(await orig<typeof import('@/lib/lembretes')>()),
  listarLembretes: vi.fn(async () => ({ lembretes: LEMBRETES, ativo: true })),
  criarLembrete: (...a: unknown[]) => criarLembrete(...(a as [])),
  apagarLembrete: vi.fn(async () => {}),
}));
vi.mock('@/lib/seguros', async (orig) => ({
  ...(await orig<typeof import('@/lib/seguros')>()),
  listSeguros: vi.fn(async () => SEGUROS),
  listVendidas: vi.fn(async () => VENDIDAS),
  listParque: vi.fn(async () => PARQUE),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import PainelPage from '@/pages/PainelPage';

const montar = () => render(<MemoryRouter><PainelPage /></MemoryRouter>);
/** Os cartões só aparecem para o tema escolhido no gráfico resumo. */
const abrir = async (id: string) => {
  fireEvent.click(await screen.findByTestId(`grafico-${id}`));
  return screen.getByTestId(`alerta-${id}`);
};

beforeEach(() => {
  openEditor.mockReset(); createNotification.mockClear(); darBaixa.mockClear(); registarBizagi.mockClear(); registarEntrega.mockClear();
  pedirAprovacao.mockClear(); decidirPedido.mockClear(); apagarParaMim.mockClear(); PEDIDOS = [];
  ADMIN = false; NOTIFS = []; LEMBRETES = []; ROLE = null; USERS = []; SEGUROS = []; VENDIDAS = []; PARQUE = []; criarLembrete.mockClear();
  localStorage.clear();
  CONTROL = [
    rec({ resp: 'AC', week198: '12P', model: 'iX1', cliente: 'Maria', chas: 'PARK1' }),       // parque sem matrícula
    rec({ resp: 'AC', fin: 'PP', model: 'X3' }),                                              // financiamento
    rec({ resp: 'ZZ', biz: '', neg: dia(30), model: 'Série 5' }),                             // bizagi (de outro comercial)
    rec({ resp: 'AC', bev: 1, chas: '', neg: dia(40), model: 'iX3', cliente: 'Luís' }),       // BEV sem chassis
    rec({ resp: 'AC', biz: '', neg: dia(20), model: 'X7', cliente: 'Rui' }),                  // bizagi (meu)
  ];
});

describe('Painel', () => {
  it('cumprimenta, resume e mostra por omissão só os negócios do próprio comercial (iniciais AC)', async () => {
    montar();
    // Primeiro e último nome (não o email nem o nome do meio).
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/Ana Costa$/);
    // Sem tema escolhido, cada tema do gráfico tem o seu cartão com o detalhe.
    expect(screen.getByTestId('alerta-sem-bizagi')).toBeInTheDocument();
    expect(screen.getByTestId('alerta-parque-sem-matricula')).toBeInTheDocument();
    // Já não há "Para tratar primeiro", botão Widget nem a linha "Em dia".
    expect(screen.queryByTestId('painel-prioridades')).not.toBeInTheDocument();
    expect(screen.queryByTestId('abrir-widget')).not.toBeInTheDocument();
    expect(screen.queryByTestId('painel-em-dia')).not.toBeInTheDocument();
    // "Os meus (AC)": parque + financiamento; o Bizagi do ZZ (Série 5) não aparece, só o meu (X7).
    expect(screen.getByTestId('grafico-parque-sem-matricula')).toBeInTheDocument();
    expect(screen.getByTestId('grafico-financiamento-bmw')).toBeInTheDocument();
    const biz = await abrir('sem-bizagi');
    expect(biz).toHaveTextContent('X7');
    expect(biz).not.toHaveTextContent('Série 5');
  });

  it('"Toda a equipa" mostra também os de outros comerciais', async () => {
    montar();
    await screen.findByTestId('painel');
    fireEvent.change(screen.getByLabelText('Ver'), { target: { value: 'equipa' } });
    expect(await abrir('sem-bizagi')).toHaveTextContent('Série 5');
  });

  it('sem os quadrados de resumo no cabeçalho: o gráfico já os cobre', async () => {
    montar();
    await screen.findByTestId('painel');
    expect(screen.getByTestId('painel-grafico')).toBeInTheDocument();
    expect(screen.queryByTestId('tile-parque')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tile-carteira')).not.toBeInTheDocument();
  });

  it('numa viatura em parque sem matrícula, o passo seguinte é pedi-la por email (sem precisar do editor)', async () => {
    montar();
    const cartao = await abrir('parque-sem-matricula');
    fireEvent.click(within(cartao).getByRole('button', { name: /iX1/ }));
    const link = await screen.findByRole('link', { name: /Pedir matrícula por email/ });
    expect(link.getAttribute('href')).toMatch(/^mailto:.+subject=Pedido%20de%20matr/);
    expect(openEditor).not.toHaveBeenCalled();
    // Depois de enviar, pode dar baixa do aviso.
    fireEvent.click(link);
    fireEvent.click(await screen.findByRole('button', { name: /dar baixa do aviso/ }));
    // Vendedor: não grava, envia o pedido ao administrador.
    await waitFor(() => expect(pedirAprovacao).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'baixa', regra: 'parque-sem-matricula', motivo: 'pedido-enviado' }), expect.stringContaining('iX1')));
    expect(darBaixa).not.toHaveBeenCalled();
  });

  it('BEV sem chassis: dar baixa da Lead CME aberta', async () => {
    montar();
    const cartao = await abrir('bev-lead-cme');
    fireEvent.click(within(cartao).getByRole('button', { name: /iX3/ }));
    fireEvent.change(await screen.findByLabelText('Nota (opcional)'), { target: { value: 'Lead 123' } });
    fireEvent.click(screen.getByRole('button', { name: /Lead CME aberta — dar baixa/ }));
    await waitFor(() => expect(pedirAprovacao).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'baixa', regra: 'bev-lead-cme', motivo: 'lead-aberta', nota: 'Lead 123' }), expect.any(String)));
    expect(darBaixa).not.toHaveBeenCalled();
  });

  it('sem Bizagi: o administrador regista o número no próprio painel', async () => {
    ADMIN = true;
    montar();
    const cartao = await abrir('sem-bizagi');
    fireEvent.click(within(cartao).getByRole('button', { name: /X7/ }));
    fireEvent.change(await screen.findByLabelText('Nº Bizagi'), { target: { value: 'BZ-77' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nº Bizagi/ }));
    await waitFor(() => expect(registarBizagi).toHaveBeenCalledWith(CONTROL.find(r => r.model === 'X7')!.id, 'BZ-77'));
  });

  it('o gráfico resumo filtra os cartões pelos temas escolhidos', async () => {
    montar();
    const g = await screen.findByTestId('painel-grafico');
    expect(within(g).getByTestId('grafico-sem-bizagi')).toHaveTextContent('1');
    fireEvent.click(within(g).getByTestId('grafico-sem-bizagi'));
    expect(within(g).getByTestId('grafico-sem-bizagi')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('alerta-sem-bizagi')).toBeInTheDocument();
    expect(screen.queryByTestId('alerta-parque-sem-matricula')).not.toBeInTheDocument();
    // Uma segunda regra junta-se à primeira.
    fireEvent.click(within(g).getByTestId('grafico-parque-sem-matricula'));
    expect(screen.getByTestId('alerta-parque-sem-matricula')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('grafico-limpar-filtro'));
    // Sem filtro voltam todos os cartões.
    expect(screen.getByTestId('alerta-sem-bizagi')).toBeInTheDocument();
    expect(screen.getByTestId('alerta-financiamento-bmw')).toBeInTheDocument();
    expect(screen.queryByTestId('painel-filtro')).not.toBeInTheDocument();
  });

  it('matriculada sem certificado: só o administrador pode prosseguir sem data (só fatura)', async () => {
    CONTROL.push(rec({ resp: 'AC', week198: '12P', mat: 'BV-22-VR', dmat: dia(30), model: 'Série 2', cliente: 'Venda BPS' }));
    const { unmount } = montar();
    fireEvent.click(within(await abrir('matriculado-sem-certificado')).getByRole('button', { name: /Série 2/ }));
    await screen.findByRole('button', { name: /Registar entrega/ });
    expect(screen.queryByTestId('acao-so-fatura')).not.toBeInTheDocument();
    unmount();
    ADMIN = true;
    montar();
    fireEvent.click(within(await abrir('matriculado-sem-certificado')).getByRole('button', { name: /Série 2/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Só fatura — prosseguir sem data/ }));
    await waitFor(() => expect(darBaixa).toHaveBeenCalledWith(expect.objectContaining({ regra: 'matriculado-sem-certificado', motivo: 'so-fatura' })));
    expect(registarEntrega).not.toHaveBeenCalled();
  });

  it('só o administrador vê "Limpar" nos cartões', async () => {
    const { unmount } = montar();
    await abrir('financiamento-bmw');
    expect(screen.queryByTestId('limpar-financiamento-bmw')).not.toBeInTheDocument();
    unmount();
    ADMIN = true;
    montar();
    await abrir('financiamento-bmw');
    expect(screen.getByTestId('limpar-financiamento-bmw')).toBeInTheDocument();
  });

  it('administrador: limpa em lote os avisos sem dado a preencher (baixa "limpo-admin")', async () => {
    ADMIN = true;
    CONTROL.push(rec({ resp: 'AC', fin: '', model: 'X5', cliente: 'Sara' }));
    montar();
    await abrir('financiamento-bmw');
    fireEvent.click(screen.getByTestId('limpar-financiamento-bmw'));
    const dlg = await screen.findByTestId('limpar-pendentes');
    fireEvent.click(within(dlg).getByLabelText('Selecionar todos'));
    fireEvent.click(within(dlg).getByRole('button', { name: /^Limpar 2/ }));
    await waitFor(() => expect(darBaixa).toHaveBeenCalledTimes(2));
    expect(darBaixa).toHaveBeenCalledWith(expect.objectContaining({ regra: 'financiamento-bmw', motivo: 'limpo-admin', email: 'ana@x.pt' }));
  });

  it('administrador: no Bizagi pede o número por linha; "não aplicável" exige nota', async () => {
    ADMIN = true;
    montar();
    await screen.findByTestId('painel');
    fireEvent.change(screen.getByLabelText('Ver'), { target: { value: 'equipa' } });
    await abrir('sem-bizagi');
    fireEvent.click(screen.getByTestId('limpar-sem-bizagi'));
    const dlg = await screen.findByTestId('limpar-pendentes');
    fireEvent.change(within(dlg).getByLabelText(/Nº Bizagi de X7/), { target: { value: 'BZ-1' } });
    fireEvent.click(within(dlg).getByLabelText(/Não aplicável: Série 5/));
    const botao = within(dlg).getByRole('button', { name: /^Limpar 2/ });
    expect(botao).toBeDisabled();                                   // falta a nota
    fireEvent.change(within(dlg).getByLabelText('Nota'), { target: { value: 'Negócio interno' } });
    expect(botao).not.toBeDisabled();
    fireEvent.click(botao);
    await waitFor(() => expect(registarBizagi).toHaveBeenCalledWith(CONTROL.find(r => r.model === 'X7')!.id, 'BZ-1'));
    expect(darBaixa).toHaveBeenCalledWith(expect.objectContaining({ regra: 'sem-bizagi', motivo: 'nao-aplicavel', nota: 'Negócio interno' }));
  });

  it('sem Bizagi: o vendedor pede e o aviso fica "por aprovar" até o administrador decidir', async () => {
    const { unmount } = montar();
    let cartao = await abrir('sem-bizagi');
    fireEvent.click(within(cartao).getByRole('button', { name: /X7/ }));
    fireEvent.change(await screen.findByLabelText('Nº Bizagi'), { target: { value: 'BZ-77' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar nº Bizagi/ }));
    const id = CONTROL.find(r => r.model === 'X7')!.id;
    await waitFor(() => expect(pedirAprovacao).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'biz', regra: 'sem-bizagi', chave: id, biz: 'BZ-77' }), expect.any(String)));
    expect(registarBizagi).not.toHaveBeenCalled();
    unmount();

    // Com o pedido pendente: o aviso mostra "por aprovar" e as ações ficam bloqueadas.
    PEDIDOS = [{ id: 7, tipo: 'biz', regra: 'sem-bizagi', chave: id, dados: { biz: 'BZ-77' }, descricao: 'X7 · Cliente',
      estado: 'pendente', created_by: 'ana@x.pt', created_by_nome: 'Ana', created_at: hoje.toISOString() }];
    montar();
    expect(await screen.findByTestId('painel-pedidos')).toHaveTextContent('Os meus pedidos por aprovar');
    cartao = await abrir('sem-bizagi');
    expect(cartao).toHaveTextContent('por aprovar');
    fireEvent.click(within(cartao).getByRole('button', { name: /X7/ }));
    expect(await screen.findByTestId('acao-pendente')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar nº Bizagi/ })).toBeDisabled();
  });

  it('administrador: aprova ou rejeita os pedidos dos vendedores', async () => {
    ADMIN = true;
    PEDIDOS = [{ id: 9, tipo: 'baixa', regra: 'bev-lead-cme', chave: 'x', dados: { motivo: 'lead-aberta', nota: 'Lead 1' }, descricao: 'iX3 · Luís',
      estado: 'pendente', created_by: 'rui@x.pt', created_by_nome: 'Rui', created_at: hoje.toISOString() }];
    montar();
    const card = await screen.findByTestId('painel-pedidos');
    expect(card).toHaveTextContent('Pedidos por aprovar');
    expect(card).toHaveTextContent('Dar baixa (Lead CME aberta)');
    expect(card).toHaveTextContent('Rui');
    fireEvent.change(within(card).getByLabelText('Nota para o vendedor'), { target: { value: 'ok' } });
    fireEvent.click(within(card).getByRole('button', { name: /Aprovar/ }));
    await waitFor(() => expect(decidirPedido).toHaveBeenCalledWith(9, true, 'ok'));
  });

  it('mostra as mensagens da administração marcadas para o Painel e cada um apaga-as só para si', async () => {
    NOTIFS = [
      { id: 'm1', title: 'Reunião às 15h', body: 'Sala 2', audience: 'all', created_by: null, created_by_nome: 'Direção', created_at: hoje.toISOString(), painel: true },
      { id: 'm2', title: 'Só no sino', body: null, audience: 'all', created_by: null, created_by_nome: null, created_at: hoje.toISOString(), painel: false },
    ];
    montar();
    const msgs = await screen.findByTestId('painel-mensagens');
    expect(msgs).toHaveTextContent('Reunião às 15h');
    expect(screen.queryByText('Só no sino')).not.toBeInTheDocument();
    fireEvent.click(within(msgs).getByLabelText('Apagar mensagem'));
    await waitFor(() => expect(apagarParaMim).toHaveBeenCalledWith('m1', 'ana@x.pt'));
    await waitFor(() => expect(screen.queryByText('Reunião às 15h')).not.toBeInTheDocument());
  });

  it('só a administração vê o botão para lançar uma mensagem, e publica-a no Painel', async () => {
    const { unmount } = montar();
    await screen.findByTestId('painel');
    expect(screen.queryByRole('button', { name: /Mensagem/ })).not.toBeInTheDocument();
    unmount();

    ADMIN = true;
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Mensagem/ }));
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Atenção' } });
    fireEvent.click(screen.getByRole('button', { name: /Publicar/ }));
    await waitFor(() => expect(createNotification).toHaveBeenCalledTimes(1));
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Atenção', painel: true, audience: 'all' }));
  });

  it('agenda um lembrete pessoal e lista os já agendados', async () => {
    LEMBRETES = [{ id: 'l1', user_email: 'ana@x.pt', texto: 'Ligar ao Rui', quando: new Date(Date.now() + 3600e3).toISOString(), disparado_em: null, created_at: '' }];
    montar();
    // Não há cartão no fundo da página: abre-se pelo botão "+ Lembrete", que conta os agendados.
    const botao = await screen.findByTestId('painel-lembrete-botao');
    expect(screen.queryByTestId('painel-lembretes')).not.toBeInTheDocument();
    await waitFor(() => expect(botao).toHaveTextContent('1'));
    fireEvent.click(botao);
    const card = await screen.findByTestId('painel-lembretes');
    expect(await within(card).findByText('Ligar ao Rui')).toBeInTheDocument();
    fireEvent.change(within(card).getByLabelText('Texto do lembrete'), { target: { value: 'Confirmar entrega X5' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Amanhã 9h' }));
    fireEvent.click(within(card).getByRole('button', { name: /Agendar/ }));
    await waitFor(() => expect(criarLembrete).toHaveBeenCalled());
    const [texto, quando, email] = criarLembrete.mock.calls[0] as unknown as [string, Date, string];
    expect(texto).toBe('Confirmar entrega X5');
    expect(quando.getHours()).toBe(9);
    expect(email).toBe('ana@x.pt');
  });

  it('perfil Genius: abre em "Toda a equipa" (entregas e Leads CME de todos) e vê os seguros pendentes', async () => {
    ROLE = 'Genius';
    // As iniciais da Ana (AC) coincidem com um comercial, mas o Genius acompanha a equipa toda.
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const seg = (over: Record<string, unknown>) => ({
      id: 's', matricula: 'AA-00-00', matricula_norm: 'AA0000', chassis: null, viatura: 'X1', area: 'bmw_vn', solicitante: 'x',
      responsavel_info: null, cancelamento_pedido_em: null, dp_desde: null, cliente: null, data_pedido: iso(dia(90)),
      inicio: iso(dia(90)), fim: null, cobertura: 'terceiros', capital_seguro: null, premio: null, seguradora: null, apolice: null,
      obs: null, arquivado: false, arquivado_em: null, motivo_arquivo: null, criado_por: null, created_at: '', updated_at: '', ...over,
    });
    SEGUROS = [
      seg({ id: 's1', matricula: '11-AA-11', matricula_norm: '11AA11', viatura: 'iX1 vendida' }),
      seg({ id: 's2', matricula: '22-BB-22', matricula_norm: '22BB22', viatura: 'X3 expirado', fim: iso(dia(5)) }),
    ];
    VENDIDAS = [{ matricula: '11-AA-11', origem: 'retail', data_venda: iso(dia(3)) }];
    PARQUE = [{ origem: 'demos', ref: 'CH1', chassis: 'CH1', matricula: '33-CC-33', modelo: 'i4', versao: 'eDrive35', marca: 'BMW', area: 'bmw_vn' }];
    CONTROL.push(rec({ resp: 'ZZ', week198: '12P', model: 'i5', cliente: 'Outro', chas: 'PARKZZ' }));
    CONTROL.push(rec({ resp: 'AC', status: 'Quente', cliente: 'Cliente Quente', model: 'X3' }));
    montar();
    expect(await screen.findByLabelText('Ver')).toHaveValue('equipa');
    expect(screen.getByTestId('alerta-parque-sem-matricula')).toHaveTextContent('i5');   // de outro comercial
    // As tarefas do vendedor/financeiro (Bizagi, financiamento) não são do Genius.
    expect(screen.queryByTestId('alerta-sem-bizagi')).not.toBeInTheDocument();
    expect(screen.queryByTestId('alerta-financiamento-bmw')).not.toBeInTheDocument();
    // Negócios quentes e comissões/animações também não, nem noutra vista.
    expect(screen.queryByTestId('alerta-negocio-quente')).not.toBeInTheDocument();
    expect(screen.queryByTestId('alerta-premio-venda')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ver'), { target: { value: 'AC' } });
    expect(screen.queryByTestId('alerta-negocio-quente')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ver'), { target: { value: 'equipa' } });
    const card = await screen.findByTestId('alerta-seguro-pendente');
    expect(card).toHaveTextContent('iX1 vendida');
    expect(card).toHaveTextContent('X3 expirado');
    expect(card).toHaveTextContent('i4 eDrive35');
    expect(within(card).getByText('3')).toBeInTheDocument();
  });

  it('seguros pendentes: os vendedores não os veem, os chefes de vendas sim', async () => {
    PARQUE = [{ origem: 'demos', ref: 'CH1', chassis: 'CH1', matricula: '33-CC-33', modelo: 'i4', versao: 'eDrive35', marca: 'BMW', area: 'bmw_vn' }];
    ROLE = 'Vendedor';
    const { unmount } = montar();
    await screen.findByTestId('painel');
    expect(screen.queryByTestId('alerta-seguro-pendente')).not.toBeInTheDocument();
    unmount();
    ROLE = 'Chefe de Vendas';
    montar();
    expect(await screen.findByTestId('alerta-seguro-pendente')).toHaveTextContent('i4 eDrive35');
    // Ao escolher um vendedor no seletor, o Diário é o dele: sem seguros.
    fireEvent.change(screen.getByLabelText('Ver'), { target: { value: 'AC' } });
    await waitFor(() => expect(screen.queryByTestId('alerta-seguro-pendente')).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Ver'), { target: { value: 'equipa' } });
    expect(await screen.findByTestId('alerta-seguro-pendente')).toBeInTheDocument();
  });

  it('administrador: escolhe um vendedor no seletor e os seguros desaparecem', async () => {
    ADMIN = true;
    PARQUE = [{ origem: 'demos', ref: 'CH1', chassis: 'CH1', matricula: '33-CC-33', modelo: 'i4', versao: 'eDrive35', marca: 'BMW', area: 'bmw_vn' }];
    CONTROL.push(rec({ resp: 'FS', week198: '12P', model: 'i5', cliente: 'Outro', chas: 'FS1' }));
    montar();
    const ver = await screen.findByLabelText('Ver');
    fireEvent.change(ver, { target: { value: 'equipa' } });
    expect(await screen.findByTestId('alerta-seguro-pendente')).toBeInTheDocument();
    fireEvent.change(ver, { target: { value: 'FS' } });
    await waitFor(() => expect(screen.queryByTestId('alerta-seguro-pendente')).not.toBeInTheDocument());
  });

  it('seletor: quem tem viaturas por entregar aparece (TS) e a vista do JD inclui quem lhe reporta', async () => {
    CONTROL = [
      rec({ resp: 'JD', type: 'VP', status: 'Matricula', week198: '12P', model: 'X5 usado', chas: 'VP1' }),
      rec({ resp: 'TS', week198: '12P', model: 'iX VU', chas: 'TS1' }),
      rec({ resp: 'AC', week198: '12P', model: 'iX1', chas: 'AC1' }),
    ];
    montar();
    const ver = await screen.findByLabelText('Ver');
    expect(within(ver).getByRole('option', { name: 'TS' })).toBeInTheDocument();
    fireEvent.change(ver, { target: { value: 'JD' } });
    const card = await screen.findByTestId('alerta-parque-sem-matricula');
    expect(card).toHaveTextContent('iX VU');
    expect(card).not.toHaveTextContent('iX1');
  });

  it('Negócios Quentes: os negócios em Quente do funil num bloco próprio', async () => {
    CONTROL.push(rec({ resp: 'AC', status: 'Quente', cliente: 'Cliente Quente', model: 'X3' }));
    montar();
    const card = await screen.findByTestId('alerta-negocio-quente');
    expect(card).toHaveTextContent('Cliente Quente');
  });

  it('administrador: escolhe um Genius no seletor e vê o Diário dele (equipa toda, sem Bizagi)', async () => {
    ADMIN = true;
    USERS = [{ nome: 'João Guedes Duarte', email: 'jgd@x.pt', perfil: 'Genius' }, { nome: 'Outro', email: 'o@x.pt', perfil: 'Vendedor' }];
    montar();
    const ver = await screen.findByLabelText('Ver');
    const opt = within(ver).getByRole('option', { name: 'João Guedes Duarte (Genius)' });
    fireEvent.change(ver, { target: { value: (opt as HTMLOptionElement).value } });
    expect(await screen.findByTestId('alerta-parque-sem-matricula')).toBeInTheDocument();
    expect(screen.queryByTestId('alerta-sem-bizagi')).not.toBeInTheDocument();
    expect(within(ver).queryByRole('option', { name: /Outro/ })).not.toBeInTheDocument();
  });
});
