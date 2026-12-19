import type { AlertaItem } from '@/lib/painel';
import {
  alertas, diasEntre, diasParaFim, fmtDia, hojeIso, parqueSemSeguro, textoVenda, vendaDe, ORIGENS_PARQUE,
  type Seguro, type ViaturaParque, type ViaturaVendida,
} from '@/lib/seguros';

/* ── Seguros no Diário ───────────────────────────────────────────────────────
 * Os pendentes do tab Seguros como linhas do cartão "Seguros pendentes", para quem
 * tem acesso a Seguros (p. ex. o perfil Genius). Mesmos critérios do tab:
 *  - vendida com seguro ativo → cancelar e arquivar (urgente);
 *  - seguro expirado por arquivar → renovar ou arquivar (urgente);
 *  - viatura do parque (Demos VN, Stock VU) sem seguro hoje → segurar;
 *  - a expirar nos próximos 30 dias → renovar ou cancelar (informação).
 * Sem dono (resp null): aparecem com qualquer escopo. Resolvem-se no tab Seguros.
 * ──────────────────────────────────────────────────────────────────────────── */

export function alertasSeguros(
  seguros: Seguro[], vendidas: ViaturaVendida[], parque: ViaturaParque[], hoje: Date = new Date(),
): AlertaItem[] {
  const dia = hojeIso(hoje);
  const a = alertas(seguros, vendidas, dia);
  const out: AlertaItem[] = [];
  const vistos = new Set<string>();
  const base = { regra: 'seguro-pendente' as const, resp: null };

  for (const s of a.vendidosAtivos) {
    const v = vendaDe(s, vendidas);
    vistos.add(s.id);
    out.push({
      ...base, id: `seguro:venda:${s.id}`, severidade: 'alta', chave: s.id,
      titulo: `${s.viatura || 'Viatura'} · ${s.matricula}`,
      detalhe: `Vendida (${v ? textoVenda(v) : 'vendida'}) com seguro ativo: cancelar e arquivar`,
      dias: v?.data_venda ? Math.max(0, diasEntre(v.data_venda.slice(0, 10), dia)) : null,
      chip: s.cancelamento_pedido_em ? 'pedido' : undefined,
    });
  }
  for (const s of a.expirados) {
    if (vistos.has(s.id)) continue;
    vistos.add(s.id);
    out.push({
      ...base, id: `seguro:expirado:${s.id}`, severidade: 'alta', chave: s.id,
      titulo: `${s.viatura || 'Viatura'} · ${s.matricula}`,
      detalhe: `Seguro terminou a ${fmtDia(s.fim)} e está por arquivar`,
      dias: s.fim ? Math.max(0, diasEntre(s.fim, dia)) : null,
    });
  }
  for (const v of parqueSemSeguro(parque, seguros, dia)) {
    out.push({
      ...base, id: `seguro:parque:${v.origem}:${v.ref}`, severidade: 'media', chave: `${v.origem}:${v.ref}`,
      titulo: `${[v.modelo, v.versao].filter(Boolean).join(' ') || 'Viatura'} · ${v.matricula}`,
      detalhe: `${ORIGENS_PARQUE[v.origem]} sem seguro hoje`,
      dias: null, chip: 'sem seguro',
    });
  }
  for (const s of a.aExpirar) {
    if (vistos.has(s.id)) continue;
    const faltam = diasParaFim(s, dia) ?? 0;
    out.push({
      ...base, id: `seguro:aexpirar:${s.id}`, severidade: 'info', chave: s.id,
      titulo: `${s.viatura || 'Viatura'} · ${s.matricula}`,
      detalhe: `Termina a ${fmtDia(s.fim)}: renovar ou cancelar`,
      dias: null, restam: faltam, chip: faltam === 0 ? 'hoje' : `faltam ${faltam} d`,
    });
  }
  return out;
}
