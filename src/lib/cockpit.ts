/* ── Cockpit (protótipo) ──────────────────────────────────────────────────────
 * O espaço pessoal do vendedor: widgets já preenchidos que cada um mostra, esconde,
 * ordena e alarga. PROTÓTIPO, só para administradores: os negócios são fictícios e o que se
 * escreve (tarefas, notas, meta, disposição) fica apenas neste browser, nunca na base de dados.
 * ──────────────────────────────────────────────────────────────────────────── */

export type WidgetId = 'meta' | 'tarefas' | 'negocios' | 'notas' | 'mix' | 'evolucao' | 'entregas';

export const WIDGETS: Record<WidgetId, { titulo: string; pergunta: string }> = {
  meta: { titulo: 'A minha meta', pergunta: 'Quanto me falta este mês?' },
  tarefas: { titulo: 'As minhas tarefas', pergunta: 'O que tenho de fazer hoje?' },
  negocios: { titulo: 'Os meus negócios', pergunta: 'Em que ponto está cada cliente?' },
  notas: { titulo: 'As minhas notas', pergunta: 'O que não me posso esquecer?' },
  mix: { titulo: 'O meu mix', pergunta: 'O que ando a vender?' },
  evolucao: { titulo: 'A minha evolução', pergunta: 'Estou a crescer ou a cair?' },
  entregas: { titulo: 'Próximas entregas', pergunta: 'Quem recebe o carro a seguir?' },
};
export const TODOS = Object.keys(WIDGETS) as WidgetId[];

export type ColunaId = 'estado' | 'modelo' | 'entrega' | 'pagamento' | 'parado';
export const COLUNAS: Record<ColunaId, string> = {
  estado: 'Estado', parado: 'Sem contacto', modelo: 'Modelo', entrega: 'Entrega', pagamento: 'Pagamento',
};

export interface NegocioDemo {
  id: string; cliente: string; estado: 'Quente' | 'Morno' | 'Carteira' | 'Matrícula';
  modelo: string; entrega: Date | null; pagamento: string; parado: number;
}
export interface Tarefa { id: string; texto: string; feita: boolean; dia: string | null; negocio: string | null }
export interface Nota { id: string; texto: string; negocio: string | null }

export interface EstadoCockpit {
  /** Widgets visíveis, por ordem. */
  ordem: WidgetId[];
  largos: WidgetId[];
  colunas: ColunaId[];
  meta: number;
  mix: 'circular' | 'barras';
  tarefas: Tarefa[];
  notas: Nota[];
}

const maisDias = (hoje: Date, n: number) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + n);
/** Dia local em AAAA-MM-DD. */
export const diaIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Clientes e negócios inventados, com datas à volta de hoje. */
export function negociosDemo(hoje: Date): NegocioDemo[] {
  return [
    { id: 'n1', cliente: 'Cliente Alfa', estado: 'Quente', modelo: 'iX1', entrega: null, pagamento: '', parado: 2 },
    { id: 'n2', cliente: 'Cliente Bravo', estado: 'Quente', modelo: 'X3', entrega: null, pagamento: '', parado: 9 },
    { id: 'n3', cliente: 'Cliente Charlie', estado: 'Morno', modelo: '120', entrega: null, pagamento: '', parado: 16 },
    { id: 'n4', cliente: 'Cliente Delta', estado: 'Matrícula', modelo: 'i4', entrega: maisDias(hoje, 3), pagamento: 'FS', parado: 1 },
    { id: 'n5', cliente: 'Cliente Eco', estado: 'Matrícula', modelo: 'X1', entrega: maisDias(hoje, 6), pagamento: 'PP', parado: 4 },
    { id: 'n6', cliente: 'Cliente Foxtrot', estado: 'Carteira', modelo: 'i5', entrega: maisDias(hoje, 34), pagamento: 'FS', parado: 11 },
    { id: 'n7', cliente: 'Cliente Golfe', estado: 'Carteira', modelo: '320d', entrega: maisDias(hoje, 52), pagamento: 'Fext', parado: 6 },
  ];
}
export const RETAILS_MES = 5;
export const OBJETIVO_EQUIPA = 7;
export const RETAILS_12M = [4, 6, 5, 7, 6, 8, 5, 3, 6, 7, 8, RETAILS_MES];
export const MIX = [
  { nome: 'Elétricos', valor: 34, cor: '#1C69D4' },
  { nome: 'Híbridos', valor: 21, cor: '#16A34A' },
  { nome: 'Combustão', valor: 15, cor: '#D97706' },
];

export function estadoInicial(hoje: Date): EstadoCockpit {
  return {
    ordem: ['meta', 'tarefas', 'negocios', 'notas', 'mix', 'evolucao'],
    largos: ['negocios', 'evolucao'],
    colunas: ['estado', 'modelo', 'entrega', 'parado'],
    meta: 8,
    mix: 'circular',
    tarefas: [
      { id: 't1', texto: 'Ligar a confirmar o test drive', feita: false, dia: diaIso(hoje), negocio: 'n1' },
      { id: 't2', texto: 'Enviar proposta revista', feita: false, dia: diaIso(maisDias(hoje, -1)), negocio: 'n2' },
      { id: 't3', texto: 'Preparar a entrega', feita: false, dia: diaIso(maisDias(hoje, 2)), negocio: 'n4' },
      { id: 't4', texto: 'Atualizar fotografias da montra', feita: true, dia: null, negocio: null },
    ],
    notas: [
      { id: 'o1', texto: 'Só atende depois das 18h. Decide com a família ao fim de semana.', negocio: 'n2' },
      { id: 'o2', texto: 'Quer instalar carregador em casa: tratar da wallbox antes da entrega.', negocio: 'n4' },
      { id: 'o3', texto: 'Ideia: convidar os clientes de elétricos para o próximo evento.', negocio: null },
    ],
  };
}

/** Muda um widget para a posição de outro. */
export function moverPara(ordem: WidgetId[], id: WidgetId, alvo: WidgetId): WidgetId[] {
  const de = ordem.indexOf(id), para = ordem.indexOf(alvo);
  if (de < 0 || para < 0 || de === para) return ordem;
  const r = ordem.filter(x => x !== id);
  r.splice(para, 0, id);
  return r;
}

/** Por fazer primeiro, por data (as sem data no fim); as feitas ficam em baixo. */
export const ordenarTarefas = (t: Tarefa[]) => [...t].sort((a, b) =>
  Number(a.feita) - Number(b.feita) || (a.dia ?? '9999').localeCompare(b.dia ?? '9999'));

const CHAVE = 'cockpit.prototipo.v1';

export function lerCockpit(hoje: Date): EstadoCockpit {
  const base = estadoInicial(hoje);
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Partial<EstadoCockpit> | null;
    if (!g || !Array.isArray(g.ordem) || !Array.isArray(g.tarefas) || !Array.isArray(g.notas)) return base;
    return {
      ...base, ...g,
      ordem: g.ordem.filter(i => TODOS.includes(i)),
      largos: (g.largos ?? base.largos).filter(i => TODOS.includes(i)),
      colunas: (g.colunas ?? base.colunas).filter(c => c in COLUNAS),
    };
  } catch { return base; }
}
export function guardarCockpit(e: EstadoCockpit) {
  try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch { /* sem armazenamento: fica só na sessão */ }
}
