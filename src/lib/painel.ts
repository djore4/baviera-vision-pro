import { supabase } from '@/integrations/supabase/client';
import type { ControlRecord } from '@/types/data';
import { isRetailType } from '@/lib/viaturas';
import { chassisKey, type EntradasParque } from '@/lib/lead-time-entrega';
import { encKey, LEAD_ANTECEDENCIA_MESES, mesesAteEntrega, type LeadsPorEnc } from '@/lib/leads-cme';
import { isNotificationVisible, type Notification } from '@/lib/notifications';

/* ── Painel do vendedor ──────────────────────────────────────────────────────
 * Ecrã inicial: o que está pendente e o que merece atenção HOJE. Tudo aqui é
 * calculado a partir dos dados que a app já tem (control_records, entradas em
 * parque) mais o registo de eventos `painel_eventos` (reduções de preço e
 * prémios, que o estado atual não permite deduzir). Funções puras: a página só
 * as chama e desenha. Os limiares estão em PRAZOS para se afinarem num só sítio.
 * ──────────────────────────────────────────────────────────────────────────── */

export const PRAZOS = {
  /** Matriculada e em parque há mais de N dias sem certificado de entrega. */
  certificadoDias: 2,
  /** Negócio fechado há N dias ou mais sem número Bizagi. */
  bizagiDias: 15,
  /** BEV sem MÊS de entrega previsto: fechado há N dias ou mais → sugerir Lead CME (com MÊS, vale a janela de LEAD_ANTECEDENCIA_MESES). */
  bevCmeDias: 30,
  /** Quanto tempo uma redução de preço fica em destaque. */
  reducaoPrecoDias: 3,
  /** Quanto tempo um prémio de venda novo fica em destaque. */
  premioDias: 7,
  /** Em parque sem matrícula pedida: a partir daqui é urgente. */
  parqueUrgenteDias: 3,
  /** Entrega prevista este mês: avisa quando faltam N dias (ou menos) para o fim do mês. */
  fimMesDias: 7,
  /** Entrega em atraso há mais de N dias (desde o fim do mês previsto) é urgente. */
  atrasoUrgenteDias: 30,
} as const;

/** Mesmos critérios do tab Pendentes (BIZAGI): só negócios de 2026 em diante e sem o resp 'JD'. */
export const BIZAGI_DESDE = new Date(2026, 0, 1);
export const BIZAGI_RESP_EXCLUIDO = 'JD';

export type RegraId =
  | 'parque-sem-matricula'
  | 'matriculado-sem-certificado'
  | 'financiamento-bmw'
  | 'sem-bizagi'
  | 'bev-lead-cme'
  | 'entrega-atrasada'
  | 'entrega-fim-mes'
  | 'reducao-preco'
  | 'premio-venda'
  | 'seguro-pendente'
  | 'negocio-quente';

export type Severidade = 'alta' | 'media' | 'info';

export interface RegraDef {
  id: RegraId;
  titulo: string;
  /** Uma frase: o que se pede à pessoa. */
  acao: string;
  /** Quem deve agir. */
  para: string;
  base: Severidade;
}

export const REGRAS: Record<RegraId, RegraDef> = {
  'parque-sem-matricula': {
    id: 'parque-sem-matricula', base: 'alta', para: 'Vendedor',
    titulo: 'Em parque sem matrícula pedida',
    acao: 'A viatura já está em parque e a matrícula ainda não foi pedida.',
  },
  'matriculado-sem-certificado': {
    id: 'matriculado-sem-certificado', base: 'alta', para: 'Vendedor',
    titulo: 'Matriculadas em parque sem certificado de entrega',
    acao: `Em parque, matriculada há mais de ${PRAZOS.certificadoDias} dias e sem certificado de entrega.`,
  },
  'financiamento-bmw': {
    id: 'financiamento-bmw', base: 'info', para: 'Vendedor · Financeiro',
    titulo: 'Oportunidade de financiamento BMW',
    acao: 'Carteira com pagamento PP ou sem informação: propor um contrato de financiamento BMW.',
  },
  'sem-bizagi': {
    id: 'sem-bizagi', base: 'media', para: 'Vendedor',
    titulo: 'Negócio fechado sem Bizagi',
    acao: `Fechado há ${PRAZOS.bizagiDias} dias ou mais e sem número Bizagi associado.`,
  },
  'bev-lead-cme': {
    id: 'bev-lead-cme', base: 'media', para: 'Vendedor',
    titulo: 'BEV: abrir Lead CME',
    acao: `Faltam ${LEAD_ANTECEDENCIA_MESES} meses ou menos para a entrega prevista e ainda não há data de abertura da Lead CME (wallbox BMW). Sem MÊS previsto: fechado há ${PRAZOS.bevCmeDias} dias ou mais.`,
  },
  'entrega-atrasada': {
    id: 'entrega-atrasada', base: 'media', para: 'Vendedor',
    titulo: 'Entrega prevista em atraso',
    acao: 'O mês previsto de entrega já passou e a viatura ainda não foi entregue: entregar ou reagendar.',
  },
  'entrega-fim-mes': {
    id: 'entrega-fim-mes', base: 'media', para: 'Vendedor',
    titulo: 'Entrega este mês sem matrícula pedida',
    acao: `Entrega prevista para este mês, faltam ${PRAZOS.fimMesDias} dias ou menos e a matrícula ainda não foi pedida.`,
  },
  'reducao-preco': {
    id: 'reducao-preco', base: 'info', para: 'Todos',
    titulo: 'Redução de PVP (Demos e Stock)',
    acao: `Preço baixou nos últimos ${PRAZOS.reducaoPrecoDias} dias.`,
  },
  'premio-venda': {
    id: 'premio-venda', base: 'info', para: 'Todos',
    titulo: 'Comissões e animações em vigor',
    acao: 'Viaturas com comissão ou animação adicional válida hoje (pelas datas definidas nos Demos).',
  },
  'seguro-pendente': {
    id: 'seguro-pendente', base: 'media', para: 'Seguros · Genius',
    titulo: 'Seguros pendentes',
    acao: 'Cancelar seguros de viaturas vendidas, renovar ou arquivar os expirados e segurar o parque.',
  },
  'negocio-quente': {
    id: 'negocio-quente', base: 'info', para: 'Vendedor',
    titulo: 'Negócios Quentes',
    acao: 'Negócios no estado Quente do funil de vendas: os mais perto de fechar.',
  },
};

/** Para onde cada cartão leva (só se a pessoa tem acesso ao tab). */
export const DESTINO: Record<RegraId, { tab: string; path: string; label: string }> = {
  // Produção e Carteira passaram para sub-tabs do Negócios (os tabs antigos estão no Arquivo).
  'parque-sem-matricula': { tab: 'negocio', path: '/negocio/producao', label: 'Produção' },
  'matriculado-sem-certificado': { tab: 'negocio', path: '/negocio/producao', label: 'Produção' },
  'financiamento-bmw': { tab: 'negocio', path: '/negocio/carteira', label: 'Carteira' },
  'sem-bizagi': { tab: 'negocio', path: '/negocio/carteira', label: 'Carteira' },
  'bev-lead-cme': { tab: 'leads-cme', path: '/kaizen/leads-cme', label: 'Leads CME' },
  'entrega-atrasada': { tab: 'negocio', path: '/negocio/carteira', label: 'Carteira' },
  'entrega-fim-mes': { tab: 'negocio', path: '/negocio/carteira', label: 'Carteira' },
  'reducao-preco': { tab: 'demos', path: '/demos', label: 'Demos' },
  'premio-venda': { tab: 'demos', path: '/demos', label: 'Demos' },
  'seguro-pendente': { tab: 'seguros', path: '/seguros', label: 'Seguros' },
  'negocio-quente': { tab: 'funil', path: '/negocio/funil', label: 'Funil' },
};

/** Nomes curtos das regras (gráfico resumo, filtros). */
export const ROTULO_CURTO: Record<RegraId, string> = {
  'parque-sem-matricula': 'Parque s/ matrícula',
  'matriculado-sem-certificado': 'Sem certificado',
  'financiamento-bmw': 'Financiamento BMW',
  'sem-bizagi': 'Sem Bizagi',
  'bev-lead-cme': 'Lead CME (BEV)',
  'entrega-atrasada': 'Entrega em atraso',
  'entrega-fim-mes': 'Entrega fim do mês',
  'reducao-preco': 'Redução de PVP',
  'premio-venda': 'Comissões/animações',
  'seguro-pendente': 'Seguros',
  'negocio-quente': 'Negócios quentes',
};

/** Ordem de apresentação dos grupos (o que exige ação primeiro, as notas informativas no fim). */
export const ORDEM_REGRAS: RegraId[] = [
  'negocio-quente', 'parque-sem-matricula', 'matriculado-sem-certificado', 'sem-bizagi', 'bev-lead-cme',
  'entrega-atrasada', 'entrega-fim-mes', 'seguro-pendente',
  'financiamento-bmw', 'reducao-preco', 'premio-venda',
];

export interface AlertaItem {
  /** Estável: serve de key e de chave de "feito". */
  id: string;
  regra: RegraId;
  severidade: Severidade;
  titulo: string;
  detalhe: string;
  resp: string | null;
  /** Dias que a situação dura (null = não se sabe, p. ex. viatura que já estava em parque antes do registo). */
  dias: number | null;
  /** Para abrir o registo (control_records.id), quando há. */
  recordId?: string;
  /** O registo de origem (para as ações do vendedor). */
  registo?: ControlRecord;
  /** Substitui o contador de dias (p. ex. "faltam 3 d"). */
  chip?: string;
  /** Dias que FALTAM (regras com prazo a contar para o fim); ordena do mais perto para o mais longe. */
  restam?: number;
  /** Rótulo livre à direita (p. ex. "−1.500 €"). */
  nota?: string;
  /** Chave da baixa em painel_baixas: o id do registo ou, nos eventos de Demos/Stock, o id do evento. */
  chave?: string;
}

export interface AlertaGrupo {
  regra: RegraDef;
  itens: AlertaItem[];
  urgentes: number;
}

/* ── Datas ─────────────────────────────────────────────────────────────────── */

const DAY = 24 * 60 * 60 * 1000;
const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Dias de calendário entre `d` e `hoje` (0 = hoje). Nunca negativo. */
export function diasDesde(d: Date | null | undefined, hoje: Date): number | null {
  if (!d || isNaN(d.getTime())) return null;
  return Math.max(0, Math.round((inicioDoDia(hoje).getTime() - inicioDoDia(d).getTime()) / DAY));
}

export const mesmoDia = (a: Date | null | undefined, b: Date) =>
  !!a && inicioDoDia(a).getTime() === inicioDoDia(b).getTime();

/* ── Regras sobre control_records ──────────────────────────────────────────── */

/** Mesma regra do filtro "Em parque" (ExtraFilters.isParked), sem importar a UI. */
const emParque = (r: ControlRecord) => r.week198.toUpperCase().includes('P') && r.status !== 'Retail';
const ABERTO = new Set(['Carteira', 'Matricula']);          // fechado e ainda por entregar
const FECHADO = new Set(['Carteira', 'Matricula', 'Retail']); // negócio fechado (carteira ou além)

const descVeiculo = (r: ControlRecord) =>
  [r.model, r.version].map(s => s.trim()).filter(Boolean).join(' ') || 'Viatura';
const descCliente = (r: ControlRecord) => r.cliente.trim() || 'sem cliente';
const chassiCurto = (r: ControlRecord) => (r.chas.trim() ? `…${r.chas.trim().slice(-7)}` : 'sem chassis');

const maisAntigoPrimeiro = (a: AlertaItem, b: AlertaItem) => {
  if (a.dias === null && b.dias === null) return a.titulo.localeCompare(b.titulo, 'pt');
  if (a.dias === null) return 1;
  if (b.dias === null) return -1;
  return b.dias - a.dias;
};

export interface ContextoPainel {
  hoje: Date;
  /** Datas de entrada em parque; null = migração por aplicar. */
  entradas: EntradasParque | null;
  /** Eventos de preço/prémio; vazio se a migração ainda não foi aplicada. */
  eventos: EventoPainel[];
  /** Leads CME já abertas (por ENC): o BEV com lead aberta deixa de gerar o aviso. Vazio/null = sem filtro. */
  leadsCme?: LeadsPorEnc | null;
  /** Avisos a que já se deu baixa: `${regra}:${id do registo}` (ver chaveBaixa). */
  baixas?: Set<string>;
  /** Só os negócios destes comerciais (iniciais); null = todos. Os eventos de Demos/Stock não têm dono. */
  resp: RespFiltro;
  /** Pendentes de Seguros (ver alertasSeguros); só para quem tem acesso ao tab Seguros. */
  seguros?: AlertaItem[];
  /** Comissões/animações adicionais das demos (demos_premios), com as datas de validade. */
  premios?: PremioDemo[];
}

/** Filtro de responsável: uma ou várias iniciais (p. ex. um chefe e quem lhe reporta); null = todos. */
export type RespFiltro = string | string[] | null;
const respsDe = (f: RespFiltro): string[] | null => (f == null ? null : Array.isArray(f) ? f : [f]);
export function filtrarResp<T extends { resp: string }>(rows: T[], f: RespFiltro): T[] {
  const lista = respsDe(f);
  if (!lista) return rows;
  const set = new Set(lista.map(x => x.trim().toUpperCase()));
  return rows.filter(r => set.has(r.resp.trim().toUpperCase()));
}

/** Comissão ou animação adicional de uma demo; vale entre `inicio` e `fim` (vazio = sem limite). */
export interface PremioDemo {
  chassis: string;
  premio: number;
  inicio: string | null;   // 'AAAA-MM-DD'
  fim: string | null;
  descricao: string | null;
  viatura: string | null;  // modelo, versão e matrícula
}

const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A comissão/animação está em vigor neste dia? */
export const premioEmVigor = (p: Pick<PremioDemo, 'inicio' | 'fim'>, hoje: Date) => {
  const d = isoDia(hoje);
  return (!p.inicio || p.inicio <= d) && (!p.fim || p.fim >= d);
};

/** Chave de uma baixa: a regra e o registo (control_records.id) ou, nos eventos, o id do evento. */
export const chaveBaixa = (regra: RegraId | string, chave: string | undefined) => `${regra}:${chave ?? ''}`;

/** Como o administrador limpa os pendentes de cada regra:
 *  - 'baixa': basta esconder o aviso (não há dado em falta que a app possa preencher);
 *  - 'bizagi' / 'certificado' / 'atraso': pede o dado em falta (ou "não aplicável", com nota). */
export type ModoLimpeza = 'baixa' | 'bizagi' | 'certificado' | 'atraso';
export const MODO_LIMPEZA: Record<RegraId, ModoLimpeza> = {
  'parque-sem-matricula': 'baixa',
  'matriculado-sem-certificado': 'certificado',
  'financiamento-bmw': 'baixa',
  'sem-bizagi': 'bizagi',
  'bev-lead-cme': 'baixa',
  'entrega-atrasada': 'atraso',
  'entrega-fim-mes': 'baixa',
  'reducao-preco': 'baixa',
  'premio-venda': 'baixa',
  'seguro-pendente': 'baixa',
  'negocio-quente': 'baixa',
};

/** Último dia do mês previsto ('AAAA/MM'), ou null se o mês não estiver definido. */
function fimDoMes(mes1: string): Date | null {
  const m = mes1.trim().match(/^(\d{4})\/(\d{1,2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]), 0) : null;
}

export function calcAlertas(control: ControlRecord[], ctx: ContextoPainel): AlertaGrupo[] {
  const { hoje, entradas } = ctx;
  const meus = filtrarResp(control, ctx.resp);
  const out: Record<RegraId, AlertaItem[]> = {
    'parque-sem-matricula': [], 'matriculado-sem-certificado': [], 'financiamento-bmw': [],
    'sem-bizagi': [], 'bev-lead-cme': [], 'entrega-atrasada': [], 'entrega-fim-mes': [],
    'reducao-preco': [], 'premio-venda': [], 'seguro-pendente': [...(ctx.seguros ?? [])], 'negocio-quente': [],
  };
  const baixado = (regra: RegraId, r: ControlRecord) => !!r.id && !!ctx.baixas?.has(chaveBaixa(regra, r.id));
  const entradaDe = (r: ControlRecord) => entradas?.get(chassisKey(r.chas)) ?? null;

  for (const r of meus) {
    const resp = r.resp || null;
    const base = { resp, recordId: r.id, registo: r, chave: r.id };

    // 0. Negócios Quentes do funil (só informação: abrem-se no Funil).
    if (r.status === 'Quente') {
      out['negocio-quente'].push({
        id: `quente:${r.id ?? r.chas}`, regra: 'negocio-quente', severidade: 'info', resp, recordId: r.id, chave: r.id,
        titulo: descCliente(r), detalhe: [descVeiculo(r), r.obs.trim()].filter(Boolean).join(' · '),
        dias: diasDesde(r.neg, hoje),
      });
      continue;
    }

    // 1. Em parque, sem matrícula pedida (nem matriculada, nem email "matrícula pedida" recebido).
    if (emParque(r) && !r.mat.trim() && !r.matPedidaEm && !baixado('parque-sem-matricula', r)) {
      const dias = diasDesde(entradaDe(r), hoje);
      out['parque-sem-matricula'].push({
        ...base, id: `parque:${r.id ?? r.chas}`, regra: 'parque-sem-matricula',
        severidade: dias === null || dias >= PRAZOS.parqueUrgenteDias ? 'alta' : 'media',
        titulo: descVeiculo(r), detalhe: `${descCliente(r)} · ${chassiCurto(r)}`, dias,
      });
    }

    // 2. Matriculada, em parque e sem certificado de entrega (data 298) há mais de N dias.
    //    O relógio é o mais recente entre a matrícula e a entrada em parque (só conta quando as duas coisas se verificam).
    if (emParque(r) && r.mat.trim() && !r.date298 && !baixado('matriculado-sem-certificado', r)) {
      const datas = [r.dmat, entradaDe(r)].filter((d): d is Date => !!d);
      const ref = datas.length ? new Date(Math.max(...datas.map(d => d.getTime()))) : null;
      const dias = diasDesde(ref, hoje);
      if (dias === null || dias > PRAZOS.certificadoDias) {
        out['matriculado-sem-certificado'].push({
          ...base, id: `cert:${r.id ?? r.chas}`, regra: 'matriculado-sem-certificado',
          severidade: dias === null || dias >= PRAZOS.certificadoDias * 2 ? 'alta' : 'media',
          titulo: descVeiculo(r), detalhe: `${descCliente(r)} · ${r.mat.trim()}`, dias,
        });
      }
    }

    // 3. Carteira com pagamento PP ou sem informação → financiamento BMW.
    if (ABERTO.has(r.status) && isRetailType(r.type)) {
      const fin = r.fin.trim().toUpperCase();
      if ((fin === '' || fin === 'PP') && !baixado('financiamento-bmw', r)) {
        out['financiamento-bmw'].push({
          ...base, id: `fin:${r.id ?? r.chas}`, regra: 'financiamento-bmw', severidade: 'info',
          titulo: descVeiculo(r), detalhe: descCliente(r), dias: diasDesde(r.neg, hoje),
          nota: fin === 'PP' ? 'PP' : 'sem info',
        });
      }
    }

    // 4. Negócio fechado há N dias ou mais sem número Bizagi.
    const diasNeg = diasDesde(r.neg, hoje);
    if (
      FECHADO.has(r.status) && !r.biz.trim() && r.neg && r.neg >= BIZAGI_DESDE &&
      r.resp !== BIZAGI_RESP_EXCLUIDO && diasNeg !== null && diasNeg >= PRAZOS.bizagiDias && !baixado('sem-bizagi', r)
    ) {
      out['sem-bizagi'].push({
        ...base, id: `bizagi:${r.id ?? r.chas}`, regra: 'sem-bizagi',
        severidade: diasNeg >= PRAZOS.bizagiDias * 2 ? 'alta' : 'media',
        titulo: descVeiculo(r), detalhe: descCliente(r), dias: diasNeg,
      });
    }

    // 5. BEV com a entrega prevista a ≤ 2 meses (ou já em atraso) e sem Lead CME aberta (tab Leads CME).
    //    Sem MÊS previsto, recorre à regra antiga: fechado há 30+ dias.
    if (r.bev === 1 && ABERTO.has(r.status) && !ctx.leadsCme?.has(encKey(r.enc)) && !baixado('bev-lead-cme', r)) {
      const meses = mesesAteEntrega(r.mes1, hoje);
      const naJanela = meses !== null ? meses <= LEAD_ANTECEDENCIA_MESES : diasNeg !== null && diasNeg >= PRAZOS.bevCmeDias;
      if (naJanela) {
        const previsto = r.mes1.trim() ? ` · entrega ${r.mes1.trim()}` : '';
        out['bev-lead-cme'].push({
          ...base, id: `cme:${r.id ?? r.enc}`, regra: 'bev-lead-cme',
          severidade: meses !== null && meses <= 0 ? 'alta' : 'media',
          titulo: descVeiculo(r), detalhe: `${descCliente(r)}${r.enc.trim() ? ` · enc. ${r.enc.trim()}` : ''}${previsto}`, dias: diasNeg,
        });
      }
    }

    // 8/9. Entregas por confirmar (o mês previsto, MÊS1, só tem precisão de mês).
    if (ABERTO.has(r.status) && isRetailType(r.type)) {
      const fim = fimDoMes(r.mes1);
      if (fim) {
        const hojeIni = inicioDoDia(hoje);
        if (fim < hojeIni) {
          const atraso = diasDesde(fim, hoje) ?? 0;
          if (!baixado('entrega-atrasada', r)) out['entrega-atrasada'].push({
            ...base, id: `atraso:${r.id ?? r.chas}`, regra: 'entrega-atrasada',
            severidade: atraso >= PRAZOS.atrasoUrgenteDias ? 'alta' : 'media',
            titulo: descVeiculo(r), detalhe: `${descCliente(r)} · previsto ${r.mes1.trim()}`, dias: atraso,
          });
        } else if (
          fim.getTime() - hojeIni.getTime() <= PRAZOS.fimMesDias * DAY &&
          !r.mat.trim() && !r.matPedidaEm && !emParque(r) && !baixado('entrega-fim-mes', r)
        ) {
          const restam = Math.round((fim.getTime() - hojeIni.getTime()) / DAY);
          out['entrega-fim-mes'].push({
            ...base, id: `fimmes:${r.id ?? r.chas}`, regra: 'entrega-fim-mes',
            severidade: restam <= 2 ? 'alta' : 'media',
            titulo: descVeiculo(r), detalhe: `${descCliente(r)} · previsto ${r.mes1.trim()}`, dias: null,
            restam, chip: restam === 0 ? 'último dia' : `faltam ${restam} d`,
          });
        }
      }
    }
  }

  // 6/7. Eventos (preço e prémio) dentro da janela de cada um.
  for (const e of ctx.eventos) {
    const dias = diasDesde(new Date(e.created_at), hoje);
    if (dias === null) continue;
    const origem = e.origem === 'stock' ? 'Stock' : 'Demo';
    const chave = String(e.id);
    const eventoBaixado = (regra: RegraId) => !!ctx.baixas?.has(chaveBaixa(regra, chave));
    if (e.tipo === 'preco_reducao' && dias < PRAZOS.reducaoPrecoDias && !eventoBaixado('reducao-preco')) {
      const antes = e.valor_antes ?? 0, depois = e.valor_depois ?? 0;
      out['reducao-preco'].push({
        id: `preco:${e.id}`, regra: 'reducao-preco', severidade: 'info', resp: null, dias, chave,
        titulo: e.descricao?.trim() || (e.origem === 'stock' ? 'Viatura de stock' : 'Demo'),
        detalhe: `${origem} · ${eur(antes)} → ${eur(depois)}`,
        nota: `−${eur(antes - depois)}`,
      });
    }
  }

  // 7. Comissões/animações adicionais em vigor hoje (pelas datas).
  for (const p of ctx.premios ?? []) {
    if (!(p.premio > 0) || !premioEmVigor(p, hoje)) continue;
    const ate = p.fim ? `até ${p.fim.slice(8, 10)}/${p.fim.slice(5, 7)}` : 'sem data de fim';
    out['premio-venda'].push({
      id: `premio:${p.chassis}`, regra: 'premio-venda', severidade: 'info', resp: null, chave: p.chassis,
      titulo: p.viatura?.trim() || `Demo ${p.chassis.slice(-7)}`,
      detalhe: [p.descricao?.trim(), ate].filter(Boolean).join(' · '),
      nota: `+${eur(p.premio)}`,
      dias: null,
      ...(p.fim ? (() => { const r = diasEntreIso(isoDia(hoje), p.fim!); return { restam: r, chip: r === 0 ? 'último dia' : `${r} d` }; })() : { chip: 'em vigor' }),
    });
  }

  return ORDEM_REGRAS.map(id => {
    const itens = out[id].sort(
      id === 'reducao-preco' ? (a, b) => (a.dias ?? 0) - (b.dias ?? 0)   // eventos: o mais recente primeiro
      : id === 'premio-venda' ? (a, b) => (a.restam ?? Infinity) - (b.restam ?? Infinity) || 0                // acaba primeiro, primeiro
      : id === 'entrega-fim-mes' ? (a, b) => (a.restam ?? 0) - (b.restam ?? 0)                    // o prazo mais curto primeiro
      : id === 'seguro-pendente' ? (a, b) => RANK_SEV[a.severidade] - RANK_SEV[b.severidade] || maisAntigoPrimeiro(a, b)
      : maisAntigoPrimeiro);
    return { regra: REGRAS[id], itens, urgentes: itens.filter(i => i.severidade === 'alta').length };
  });
}

const diasEntreIso = (a: string, b: string) =>
  Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / DAY);
const RANK_SEV: Record<Severidade, number> = { alta: 0, media: 1, info: 2 };
const eur = (n: number) => `${Math.round(n).toLocaleString('pt-PT')} €`;

/** As tarefas que pedem ação (exclui as informativas), as mais urgentes e antigas primeiro. */
export function principaisTarefas(grupos: AlertaGrupo[], max = 6): AlertaItem[] {
  const rank: Record<Severidade, number> = { alta: 0, media: 1, info: 2 };
  return grupos
    .flatMap(g => g.itens)
    .filter(i => i.severidade !== 'info')
    .sort((a, b) => rank[a.severidade] - rank[b.severidade] || maisAntigoPrimeiro(a, b))
    .slice(0, max);
}

/* ── Resumo do dia ─────────────────────────────────────────────────────────── */

export interface ResumoDia {
  negociosHoje: number;
  entregasHoje: number;
  matriculasHoje: number;
  emParque: number;
  carteira: number;
}

export type TileKey = 'negocios' | 'matriculas' | 'entregas' | 'parque' | 'carteira';

/** As viaturas por trás de cada número do resumo do dia (a mesma regra dos totais). */
export function calcDetalheDia(control: ControlRecord[], hoje: Date, resp: RespFiltro): Record<TileKey, ControlRecord[]> {
  const veic = filtrarResp(control, resp).filter(r => isRetailType(r.type));
  const porData = (campo: 'neg' | 'date298' | 'dmat') => (a: ControlRecord, b: ControlRecord) =>
    (b[campo]?.getTime() ?? 0) - (a[campo]?.getTime() ?? 0);
  return {
    negocios: veic.filter(r => FECHADO.has(r.status) && mesmoDia(r.neg, hoje)),
    entregas: veic.filter(r => r.status === 'Retail' && mesmoDia(r.date298, hoje)),
    matriculas: veic.filter(r => mesmoDia(r.dmat, hoje)),
    parque: veic.filter(emParque),
    carteira: veic.filter(r => ABERTO.has(r.status)).sort((a, b) => a.mes1.localeCompare(b.mes1) || porData('neg')(a, b)),
  };
}

export function calcResumoDia(control: ControlRecord[], hoje: Date, resp: RespFiltro): ResumoDia {
  const d = calcDetalheDia(control, hoje, resp);
  return {
    negociosHoje: d.negocios.length, entregasHoje: d.entregas.length, matriculasHoje: d.matriculas.length,
    emParque: d.parque.length, carteira: d.carteira.length,
  };
}

/* ── "Os meus": do utilizador para as iniciais do comercial ─────────────────── */

/** As iniciais usadas em control_records.resp (primeira e última palavra do nome) — só se
 *  existirem nos dados; não se inventa um comercial. */
export function meuResp(nome: string | null | undefined, resps: string[]): string | null {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return null;
  const ini = (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  return resps.find(r => r.trim().toUpperCase() === ini) ?? null;
}

/* ── Mensagens da administração no Painel ──────────────────────────────────── */

/** Mensagens fixadas no Painel: marcadas `painel`, por expirar e destinadas a esta pessoa. */
export function mensagensDoPainel(
  todas: Notification[], email: string | null, canView: (tab: string) => boolean, agora: Date = new Date(),
): Notification[] {
  return todas
    .filter(n => n.painel === true)
    .filter(n => !n.expira_em || new Date(n.expira_em).getTime() > agora.getTime())
    .filter(n => isNotificationVisible(n, email, canView));
}

/* ── Dados: eventos de preço e prémio ──────────────────────────────────────── */

export interface EventoPainel {
  id: number;
  tipo: 'preco_reducao' | 'premio';
  origem: 'demo' | 'stock';
  chave: string;
  descricao: string | null;
  valor_antes: number | null;
  valor_depois: number | null;
  created_at: string;
}

/** Eventos dos últimos dias que o painel ainda mostra. Vazio se a tabela não existir (migração por aplicar). */
export async function carregarEventosPainel(): Promise<EventoPainel[]> {
  const dias = Math.max(PRAZOS.reducaoPrecoDias, PRAZOS.premioDias) + 1;
  const desde = new Date(Date.now() - dias * DAY).toISOString();
  const { data, error } = await supabase
    .from('painel_eventos')
    .select('id, tipo, origem, chave, descricao, valor_antes, valor_depois, created_at')
    .gte('created_at', desde)
    .order('created_at', { ascending: false });
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw new Error(error.message);
  }
  return (data ?? []) as EventoPainel[];
}

/* ── Nome ──────────────────────────────────────────────────────────────────── */

export { nomeCurto } from '@/lib/nome';

/* ── Baixas e ações do vendedor ────────────────────────────────────────────── */

export interface Baixa {
  id: number;
  regra: string;
  chave: string;
  motivo: string;
  nota: string | null;
  descricao: string | null;
  created_by: string;
  created_at: string;
}

const tabelaEmFalta = (e: { code?: string }) => e.code === '42P01' || e.code === 'PGRST205';
const funcaoEmFalta = (e: { code?: string }) => e.code === 'PGRST202' || e.code === '42883';
const MIGRACAO = 'Falta aplicar a migração do Diário na base de dados.';

/** Baixas dos últimos 60 dias. Vazio se a tabela não existir. */
export async function carregarBaixas(): Promise<Baixa[]> {
  const desde = new Date(Date.now() - 60 * DAY).toISOString();
  const { data, error } = await supabase.from('painel_baixas').select('*').gte('created_at', desde).order('created_at', { ascending: false });
  if (error) {
    if (tabelaEmFalta(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? []) as Baixa[];
}

/** Dá baixa a um aviso: sai da lista de toda a equipa e fica registado quem e porquê. */
export async function darBaixa(input: {
  /** O id do registo (control_records.id) ou, nos eventos, o id do evento (ver AlertaItem.chave). */
  regra: RegraId; recordId: string; motivo: string; nota?: string; descricao?: string; email: string;
}): Promise<void> {
  const { error } = await supabase.from('painel_baixas').insert({
    regra: input.regra, chave: input.recordId, motivo: input.motivo,
    nota: input.nota?.trim() || null, descricao: input.descricao ?? null, created_by: input.email.toLowerCase(),
  });
  if (error) {
    if (error.code === '23505') return;                       // já tinha baixa: o objetivo está cumprido
    throw new Error(tabelaEmFalta(error) ? MIGRACAO : error.message);
  }
}

export async function reporBaixa(id: number): Promise<void> {
  const { error } = await supabase.from('painel_baixas').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

const MSG_RPC: Record<string, string> = {
  sem_acesso: 'Sem acesso ao Diário.',
  biz_invalido: 'Número Bizagi inválido.',
  data_invalida: 'Data inválida (não no futuro; até 30 dias atrás, ou 2 anos para o administrador).',
  mes_invalido: 'Mês inválido.',
  registo_invalido: 'O registo mudou entretanto (já tem Bizagi, já foi entregue, ou não está matriculado). Atualiza a página.',
};

async function rpc(fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(fn as never, args as never);
  if (!error) return;
  if (funcaoEmFalta(error)) throw new Error(MIGRACAO);
  const chave = Object.keys(MSG_RPC).find(k => error.message.includes(k));
  throw new Error(chave ? MSG_RPC[chave] : error.message);
}

export const registarBizagi = (id: string, biz: string) => rpc('painel_registar_biz', { p_id: id, p_biz: biz });
export const registarEntrega = (id: string, dataIso: string) => rpc('painel_registar_entrega', { p_id: id, p_data: dataIso });
export const reagendarEntrega = (id: string, mes: string) => rpc('painel_reagendar', { p_id: id, p_mes: mes });

/* ── Pedidos de aprovação (vendedor → administrador) ───────────────────────── */

/** O que um vendedor pede no Diário. Só entra em vigor quando o administrador aprova. */
export type AcaoPedido =
  | { tipo: 'baixa'; regra: string; chave: string; motivo: string; nota?: string }
  | { tipo: 'repor'; regra: string; chave: string; baixaId: number }
  | { tipo: 'biz'; regra: string; chave: string; biz: string }
  | { tipo: 'entrega'; regra: string; chave: string; data: string }
  | { tipo: 'reagendar'; regra: string; chave: string; mes: string };

export interface PedidoPainel {
  id: number;
  /** 'carteira': passar um negócio do Funil a Carteira (pedirPassagemCarteira); os outros vêm do Diário. */
  tipo: AcaoPedido['tipo'] | 'carteira';
  regra: string;
  chave: string;
  dados: { motivo?: string; nota?: string | null; biz?: string; data?: string; mes?: string; neg?: string; baixa_id?: number };
  descricao: string | null;
  estado: 'pendente' | 'aprovado' | 'rejeitado';
  created_by: string;
  created_by_nome: string | null;
  created_at: string;
}

const MSG_PEDIDO: Record<string, string> = {
  pedido_pendente: 'Já há um pedido à espera de aprovação.',
  negocio_invalido: 'Só podes pedir por negócios teus que estejam no funil. Atualiza a página.',
  negocio_incompleto: 'O negócio não está pronto: precisa de cliente, tipo e modelo e tem de estar no funil.',
  data_neg_invalida: 'Data de negócio inválida (não no futuro, até um ano atrás).',
  pedido_invalido: 'Pedido inválido.',
  pedido_decidido: 'Este pedido já foi decidido. Atualiza a página.',
  so_admin: 'Só o administrador pode fazer esta alteração.',
};

async function rpcPedido(fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(fn as never, args as never);
  if (!error) return;
  if (funcaoEmFalta(error) || tabelaEmFalta(error)) throw new Error(MIGRACAO);
  const todas = { ...MSG_RPC, ...MSG_PEDIDO };
  const chave = Object.keys(todas).find(k => error.message.includes(k));
  throw new Error(chave ? todas[chave] : error.message);
}

/** Envia o pedido à administração (chega-lhe como notificação). */
export function pedirAprovacao(acao: AcaoPedido, descricao?: string): Promise<void> {
  const { tipo, regra, chave } = acao;
  const dados =
    acao.tipo === 'baixa' ? { motivo: acao.motivo, nota: acao.nota?.trim() || null }
    : acao.tipo === 'repor' ? { baixa_id: acao.baixaId }
    : acao.tipo === 'biz' ? { biz: acao.biz.trim() }
    : acao.tipo === 'entrega' ? { data: acao.data }
    : { mes: acao.mes };
  return rpcPedido('painel_pedir', { p_tipo: tipo, p_regra: regra, p_chave: chave, p_dados: dados, p_descricao: descricao ?? null });
}

/** Vendedor: pede para passar um negócio seu do Funil a Carteira. */
export const pedirPassagemCarteira = (id: string, d: { neg: string; mes: string; nota?: string }): Promise<void> =>
  rpcPedido('funil_pedir_carteira', { p_id: id, p_neg: d.neg, p_mes: d.mes, p_nota: d.nota?.trim() || null });

/** Pedidos pendentes (o administrador vê todos; cada um, os seus). Vazio se a tabela não existir. */
export async function carregarPedidos(): Promise<PedidoPainel[]> {
  const { data, error } = await supabase.from('painel_pedidos' as never).select('*')
    .eq('estado', 'pendente').order('created_at', { ascending: true });
  if (error) {
    if (tabelaEmFalta(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? []) as unknown as PedidoPainel[];
}

/** Administrador: aprova (a alteração entra em vigor) ou rejeita; quem pediu é notificado. */
export const decidirPedido = (id: number, aprovar: boolean, nota?: string) =>
  rpcPedido('painel_decidir', { p_id: id, p_aprovar: aprovar, p_nota: nota?.trim() || null });

const MOTIVO_TXT: Record<string, string> = {
  'lead-aberta': 'Lead CME aberta', 'nao-aplicavel': 'não aplicável', 'pedido-enviado': 'pedido de matrícula enviado',
  'proposta-feita': 'proposta de financiamento feita', 'nao-pretende': 'cliente não pretende financiamento',
  'ja-tratado': 'já tratado fora da app', 'so-fatura': 'só fatura',
};

/** "Dar baixa (Lead CME aberta)", "Registar Bizagi BZ-1"… */
export function textoPedido(p: Pick<PedidoPainel, 'tipo' | 'dados'>): string {
  const d = p.dados ?? {};
  switch (p.tipo) {
    case 'baixa': return `Dar baixa (${MOTIVO_TXT[d.motivo ?? ''] ?? d.motivo ?? ''})`;
    case 'repor': return 'Repor o aviso';
    case 'biz': return `Registar Bizagi ${d.biz ?? ''}`;
    case 'entrega': return `Registar entrega a ${d.data ? new Date(`${d.data}T12:00:00`).toLocaleDateString('pt-PT') : ''}`;
    case 'reagendar': return `Reagendar entrega para ${d.mes ?? ''}`;
    case 'carteira': return `Passar a negócio (Carteira) · negócio a ${d.neg ? new Date(`${d.neg}T12:00:00`).toLocaleDateString('pt-PT') : '—'}, entrega ${d.mes ?? ''}`;
    default: return p.tipo;
  }
}

/* ── Dados: comissões/animações das demos ──────────────────────────────────── */

/** As comissões/animações adicionais das demos (demos_premios) com a viatura. Sem as colunas de datas
 *  (migração por aplicar) valem sem limite. Vazio se a tabela não existir ou sem acesso. */
export async function carregarPremiosDemo(): Promise<PremioDemo[]> {
  type Linha = { chassis: string; premio: number; inicio?: string | null; fim?: string | null; descricao?: string | null };
  let res = await supabase.from('demos_premios').select('chassis, premio, inicio, fim, descricao');
  if (res.error) res = await supabase.from('demos_premios').select('chassis, premio') as typeof res;
  if (res.error || !res.data?.length) return [];
  const linhas = res.data as Linha[];
  const { data: vs } = await supabase.from('viaturas').select('chassis, modelo, versao, matricula')
    .in('chassis', linhas.map(l => l.chassis));
  const desc = new Map((vs ?? []).map((v: { chassis: string; modelo: string | null; versao: string | null; matricula: string | null }) =>
    [v.chassis, [[v.modelo, v.versao].map(x => (x ?? '').trim()).filter(Boolean).join(' '), (v.matricula ?? '').trim()].filter(Boolean).join(' · ')]));
  return linhas.map(l => ({
    chassis: l.chassis, premio: Number(l.premio), inicio: l.inicio ?? null, fim: l.fim ?? null,
    descricao: l.descricao ?? null, viatura: desc.get(l.chassis) || null,
  }));
}
