import type { ControlRecord } from '@/types/data';
import type { VuRecord } from '@/lib/control-records-vu';
import { isVuFunilStatus } from '@/lib/control-records-vu';
import type { Seguro } from '@/lib/seguros';
import type { EotContract } from '@/lib/eot';

/* ── Pesquisa global ──────────────────────────────────────────────────────────
 * Uma caixa (Ctrl+K) que encontra uma viatura, cliente ou contrato pelo que se
 * tem à mão: matrícula, chassis, nº de encomenda, Bizagi, contrato, nome.
 * Tudo puro: transforma cada fonte em "candidatos" e filtra. Quem chama decide
 * o que carregar (só as fontes a que a pessoa tem acesso).
 * ──────────────────────────────────────────────────────────────────────────── */

export type FonteKey = 'vn' | 'vu' | 'demos' | 'stock' | 'seguros' | 'eot';

export const FONTES: Record<FonteKey, string> = {
  vn: 'Vendas VN', vu: 'Vendas VU', demos: 'Demos', stock: 'Stock VU', seguros: 'Seguros', eot: 'End-of-Term',
};

export interface Candidato {
  id: string;
  fonte: FonteKey;
  titulo: string;
  detalhe: string;
  /** Identificadores (matrícula, chassis, contrato…): pesam mais e aceitam escrita sem hífens/espaços. */
  ids: string[];
  /** Outros textos pesquisáveis (cliente, responsável, modelo…). */
  texto: string[];
  /** Tabs onde abrir, por ordem de preferência (a primeira a que a pessoa tem acesso). */
  tabs: string[];
  /** control_records.id (VN): permite abrir o registo em vez de só o tab. */
  recordId?: string;
}

const semAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const normaliza = (s: string) => semAcentos(s).replace(/\s+/g, ' ').trim();
/** Só letras e dígitos: '12-AB-34' e '12 ab 34' dão o mesmo. */
export const compacto = (s: string) => semAcentos(s).replace(/[^a-z0-9]/g, '');

export const MIN_CARACTERES = 2;
export const MAX_POR_FONTE = 6;

export interface GrupoPesquisa { fonte: FonteKey; titulo: string; total: number; itens: Candidato[] }

interface Indexado { c: Candidato; hay: string; hayC: string; idsC: string[] }
const indexa = (c: Candidato): Indexado => {
  const hay = normaliza([c.titulo, c.detalhe, ...c.ids, ...c.texto].join(' '));
  return { c, hay, hayC: compacto(hay), idsC: c.ids.map(compacto).filter(Boolean) };
};

/** Pontuação de um candidato para a pesquisa, ou 0 se não corresponde. Todos os termos têm de aparecer. */
function pontua(ix: Indexado, termos: string[]): number {
  let pts = 0;
  for (const t of termos) {
    const tc = compacto(t);
    const noTexto = ix.hay.includes(t) || (tc.length >= 2 && ix.hayC.includes(tc));
    if (!noTexto) return 0;
    const idExato = tc.length > 0 && ix.idsC.some(i => i === tc);
    const idPrefixo = tc.length > 0 && ix.idsC.some(i => i.startsWith(tc));
    const idContem = tc.length > 0 && ix.idsC.some(i => i.includes(tc));
    pts += idExato ? 6 : idPrefixo ? 4 : idContem ? 3 : 1;
  }
  return pts;
}

export function pesquisar(consulta: string, candidatos: readonly Candidato[], max = MAX_POR_FONTE): GrupoPesquisa[] {
  const q = normaliza(consulta);
  if (q.replace(/\s/g, '').length < MIN_CARACTERES) return [];
  const termos = q.split(' ').filter(Boolean);
  const porFonte = new Map<FonteKey, { c: Candidato; pts: number }[]>();
  for (const c of candidatos) {
    const pts = pontua(indexa(c), termos);
    if (pts > 0) porFonte.set(c.fonte, [...(porFonte.get(c.fonte) ?? []), { c, pts }]);
  }
  return (Object.keys(FONTES) as FonteKey[])
    .filter(f => porFonte.has(f))
    .map(f => {
      const ord = porFonte.get(f)!.sort((a, b) => b.pts - a.pts || a.c.titulo.localeCompare(b.c.titulo, 'pt'));
      return { fonte: f, titulo: FONTES[f], total: ord.length, itens: ord.slice(0, max).map(x => x.c) };
    });
}

/* ── Fontes → candidatos ───────────────────────────────────────────────────── */

const junta = (...p: (string | null | undefined)[]) => p.map(x => (x ?? '').trim()).filter(Boolean).join(' · ');
const veiculo = (model?: string | null, version?: string | null) => junta(model, version) || 'Viatura';

export function candidatosVn(control: readonly ControlRecord[]): Candidato[] {
  return control.map((r, i) => ({
    id: `vn:${r.id ?? i}`, fonte: 'vn', recordId: r.id,
    titulo: veiculo(r.model, r.version),
    detalhe: junta(r.cliente, r.resp, r.mat || r.chas, r.status),
    ids: [r.mat, r.chas, r.enc, r.biz],
    texto: [r.cliente, r.resp],
    tabs: r.status === 'Retail' ? ['retails', 'producao', 'carteira'] : ['carteira', 'producao', 'retails'],
  }));
}

export function candidatosVu(recs: readonly VuRecord[]): Candidato[] {
  return recs.map((r, i) => ({
    id: `vu:${r.id ?? i}`, fonte: 'vu',
    titulo: veiculo(r.model, r.version),
    detalhe: junta(r.cliente, r.resp, r.mat || r.chassis, r.status),
    ids: [r.mat, r.chassis, r.biz],
    texto: [r.cliente, r.resp],
    tabs: isVuFunilStatus(r.status) ? ['funil-vu', 'wip'] : ['wip', 'funil-vu'],
  }));
}

export interface ViaturaPesq { chassis: string | null; matricula: string | null; marca: string | null; modelo: string | null; versao: string | null; encomenda?: string | null }
export function candidatosDemos(vs: readonly ViaturaPesq[]): Candidato[] {
  return vs.map((v, i) => ({
    id: `demos:${v.chassis ?? i}`, fonte: 'demos',
    titulo: veiculo(v.modelo, v.versao), detalhe: junta(v.marca, v.matricula || v.chassis),
    ids: [v.matricula, v.chassis, v.encomenda], texto: [v.marca], tabs: ['demos'],
  }));
}

export interface RetomaPesq { id: string; marca: string; modelo: string; matricula: string | null; arquivada: boolean }
export function candidatosStock(rs: readonly RetomaPesq[]): Candidato[] {
  return rs.map(r => ({
    id: `stock:${r.id}`, fonte: 'stock',
    titulo: junta(r.marca, r.modelo), detalhe: junta(r.matricula, r.arquivada ? 'arquivada' : null),
    ids: [r.matricula], texto: [r.marca], tabs: ['stock'],
  }));
}

export function candidatosSeguros(ss: readonly Seguro[]): Candidato[] {
  return ss.map(s => ({
    id: `seguro:${s.id}`, fonte: 'seguros',
    titulo: s.viatura || s.matricula,
    detalhe: junta(s.matricula, s.cliente, s.apolice ? `apólice ${s.apolice}` : null, s.arquivado ? 'arquivado' : null),
    ids: [s.matricula, s.chassis, s.apolice], texto: [s.viatura, s.cliente, s.solicitante], tabs: ['seguros'],
  }));
}

export function candidatosEot(cs: readonly EotContract[]): Candidato[] {
  return cs.map(c => ({
    id: `eot:${c.contrato}`, fonte: 'eot',
    titulo: c.cliente || `Contrato ${c.contrato}`,
    detalhe: junta(`contrato ${c.contrato}`, c.matricula, junta(c.marca, c.modelo), c.data_fim),
    ids: [c.contrato, c.matricula], texto: [c.cliente, c.vendedor, c.marca, c.modelo], tabs: ['end-of-term'],
  }));
}
