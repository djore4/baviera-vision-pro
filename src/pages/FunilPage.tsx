import { useCallback, useEffect, useMemo, useState } from 'react';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useRecordEditor } from '@/components/RecordEditor';
import { FunilBoard, FUNIL_STATUSES, type FunilRow } from '@/components/funil/FunilBoard';
import { PassarNegocioDialog } from '@/components/funil/PassarNegocioDialog';
import { PedidosAprovacao } from '@/components/painel/PedidosAprovacao';
import { carregarPedidos, type PedidoPainel } from '@/lib/painel';
import { negocioMeu, useMinhasIniciais } from '@/lib/funil-escopo';

export default function FunilPage() {
  const { data, refresh } = useData();
  const { openEditor, openNew, deleteRecord } = useRecordEditor();
  // Espelha a política RLS de control_records: escreve tudo quem edita Dados ou Database; quem só
  // edita o Funil (vendedor) escreve apenas os seus negócios (RESP = as suas iniciais).
  const { canEdit, isAdmin } = usePermissions();
  const editaTudo = canEdit('dados') || canEdit('database');
  const editaOsSeus = !editaTudo && canEdit('funil');

  const minhas = useMinhasIniciais(editaOsSeus);

  const records = useMemo<FunilRow[]>(() =>
    (data?.control ?? [])
      .filter(r => (FUNIL_STATUSES as string[]).includes(r.status))
      .map(r => ({ id: r.id, status: r.status as FunilRow['status'], resp: r.resp, version: r.version, cliente: r.cliente, obs: r.obs })),
    [data]
  );

  const podeEscrever = editaTudo || (editaOsSeus && minhas.length > 0);
  const podeNoNegocio = (r: FunilRow) => editaTudo || (editaOsSeus && negocioMeu(r.resp, minhas));

  // Passar a Carteira: o vendedor pede, o administrador decide (aqui ou no Diário). Cada um só recebe os
  // seus pedidos; o administrador, todos. Volta a ler quando os negócios mudam ou se regressa à página.
  const [pedidos, setPedidos] = useState<PedidoPainel[]>([]);
  const [aPassar, setAPassar] = useState<string | null>(null);
  const comPedidos = isAdmin || editaOsSeus;
  const lerPedidos = useCallback(async () => {
    if (!comPedidos) return;
    try { setPedidos((await carregarPedidos()).filter(p => p.tipo === 'carteira')); } catch { /* fica o que havia */ }
  }, [comPedidos]);
  useEffect(() => {
    lerPedidos();
    window.addEventListener('focus', lerPedidos);
    return () => window.removeEventListener('focus', lerPedidos);
  }, [lerPedidos, data]);
  const pendentes = useMemo(() => new Set(pedidos.map(p => p.chave)), [pedidos]);

  // Negócio novo entra no funil como Frio (do responsável filtrado, se houver) e segue o fluxo normal.
  // O vendedor só cria negócios seus: o responsável é sempre uma das suas iniciais.
  const novoNegocio = (resp: string | null) => {
    const r = editaOsSeus ? (resp && negocioMeu(resp, minhas) ? resp : minhas[0]) : resp;
    openNew({ status: 'Frio', type: 'VN', ...(r ? { resp: r } : {}) });
  };

  return (
    <div className="space-y-4">
    <PedidosAprovacao pedidos={pedidos} isAdmin={isAdmin} onMudou={async () => { await Promise.all([refresh(), lerPedidos()]); }} />
    <FunilBoard
      records={records}
      onEdit={podeEscrever ? openEditor : undefined}
      onNew={podeEscrever ? novoNegocio : undefined}
      onDelete={podeEscrever ? deleteRecord : undefined}
      canWriteRow={podeNoNegocio}
      onPassar={editaOsSeus && podeEscrever ? setAPassar : undefined}
      pendentes={pendentes}
    />
    <PassarNegocioDialog negocio={aPassar ? data?.control.find(r => r.id === aPassar) ?? null : null}
      onClose={() => setAPassar(null)} onEditar={openEditor} onPedido={lerPedidos} />
    </div>
  );
}
