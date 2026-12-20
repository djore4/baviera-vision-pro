import { useEffect, useRef } from 'react';
import { usePermissions } from '@/contexts/PermissionsContext';
import { saudacao, useDiario } from '@/hooks/useDiario';
import { publicarNoWidget, resumoParaWidget, WIDGET_VERSAO } from '@/lib/widget-diario';

/* ── /widget/dados ───────────────────────────────────────────────────────────
 * Rota sem interface, aberta pela app Android em segundo plano (WebView invisível)
 * para atualizar o widget do ambiente de trabalho. Corre o useDiario com a vista
 * por omissão do utilizador (Os meus para comerciais, Toda a equipa para chefia e
 * Genius) e entrega o resumo à app. No browser não faz nada de útil.
 * ──────────────────────────────────────────────────────────────────────────── */

function Publicador() {
  const d = useDiario();
  const enviado = useRef<string | null>(null);

  useEffect(() => {
    if (!d.pronto || !d.atualizadoEm) return;
    const marca = d.atualizadoEm.toISOString();
    if (enviado.current === marca) return;
    enviado.current = marca;
    const vista = d.escopoAtual === 'meus' && d.eu ? `Os meus (${[d.eu, ...d.reportaA].join(' + ')})` : 'Toda a equipa';
    publicarNoWidget(resumoParaWidget({
      saudacao: saudacao(d.hoje.getHours()), nome: d.nomeSaudacao || null, vista,
      grupos: d.grupos, mensagens: d.mensagens, resumo: d.resumo, agora: d.atualizadoEm,
    }));
  }, [d.pronto, d.atualizadoEm, d.escopoAtual, d.eu, d.reportaA, d.hoje, d.nomeSaudacao, d.grupos, d.mensagens, d.resumo]);

  return <p className="p-4 text-sm text-muted-foreground">A atualizar o widget do Diário…</p>;
}

export default function WidgetDadosPage() {
  const { canView } = usePermissions();
  const semAcesso = !canView('painel');
  useEffect(() => {
    if (semAcesso) publicarNoWidget({ v: WIDGET_VERSAO, estado: 'sem-acesso' });
  }, [semAcesso]);
  if (semAcesso) return <p className="p-4 text-sm text-muted-foreground">Sem acesso ao Diário.</p>;
  return <Publicador />;
}
