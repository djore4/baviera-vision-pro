import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Copy, Loader2, Lock, LockOpen, Plus, Save, Shuffle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { btnGhost, btnPrimary, btnSecondary, chip } from '@/lib/chip';
import { cn } from '@/lib/utils';
import type { Reserva } from '@/lib/agenda';
import {
  JANELA, TOLERANCIA, adicionarPessoa, adicionarRegra, apagarRegra, apagarRonda, ativarPessoa, carregarAtribuicao, equilibrio, fmtDia,
  gravarExcecao, guardarRonda, isoDia, montarLote, proporDiferente, proximoPeriodo, repetida, reservasDaQuinzena, rondasAnteriores,
  textoEquipa, textoRegra, type DadosAtribuicao, type Excecao, type Linha, type Ronda, type TipoRegra, type ViaturaLote,
} from '@/lib/atribuicao';

/* ── Atribuição quinzenal de viaturas (Demos → Atribuição, só administrador) ──
 * Distribuição: a app propõe (rotação equilibrada, lib/atribuicao.ts), o administrador ajusta e
 * guarda. Viaturas: o que entra no lote. Pessoas: quem recebe. Equilíbrio: o que cada um teve.
 * Nada passa para a Agenda; a lista para a equipa copia-se sem valores nem saldos.
 * ──────────────────────────────────────────────────────────────────────────── */

type Aba = 'distribuicao' | 'viaturas' | 'pessoas' | 'equilibrio';
type Escolha = { chassis: string | null; manual: boolean };

const eur0 = (n: number) => `${Math.round(n).toLocaleString('pt-PT')} €`;
const saldoTxt = (n: number) => `${n > 0 ? '+' : ''}${eur0(n)}`;
const cartao = 'rounded-xl border border-border bg-card p-3';
const campo = 'rounded-lg border border-border bg-background px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary';
const th = 'px-2.5 py-2 text-left font-semibold whitespace-nowrap border-b border-border';
const td = 'px-2.5 py-1.5 whitespace-nowrap';

export default function AtribuicaoPanel() {
  const [dados, setDados] = useState<DadosAtribuicao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>('distribuicao');
  // Quinzena aberta: guardada (rondaId) ou nova.
  const [rondaId, setRondaId] = useState<string | null>(null);
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [notas, setNotas] = useState('');
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({});
  const [trancadas, setTrancadas] = useState<Set<string>>(new Set());
  const [alterada, setAlterada] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [agendaFalhou, setAgendaFalhou] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const abrir = useCallback((r: Ronda | null, rondas: Ronda[]) => {
    const p = r ?? proximoPeriodo(rondas, new Date());
    setRondaId(r?.id ?? null);
    setInicio(p.inicio); setFim(p.fim); setNotas(r?.notas ?? '');
    setEscolhas(Object.fromEntries((r?.linhas ?? []).map(l => [l.pessoa_id, { chassis: l.chassis, manual: l.manual }])));
    setTrancadas(new Set());
    setAlterada(false);
    setTentativa(0);
  }, []);

  const carregar = useCallback(async () => {
    const d = await carregarAtribuicao();
    setDados(d);
    return d;
  }, []);

  useEffect(() => {
    carregar().then(d => {
      const hoje = isoDia(new Date());
      abrir(d.rondas.find(r => r.inicio <= hoje && hoje <= r.fim) ?? null, d.rondas);
    }).catch(e => setErro((e as Error).message));
  }, [carregar, abrir]);

  const datasOk = !!inicio && !!fim && fim >= inicio;
  useEffect(() => {
    if (!datasOk) return;
    let vivo = true;
    reservasDaQuinzena(inicio, fim)
      .then(r => { if (vivo) { setReservas(r); setAgendaFalhou(false); } })
      .catch(() => { if (vivo) { setReservas([]); setAgendaFalhou(true); } });
    return () => { vivo = false; };
  }, [inicio, fim, datasOk]);

  const ronda = dados?.rondas.find(r => r.id === rondaId) ?? null;
  const lote = useMemo(
    () => (dados && datasOk ? montarLote(dados.viaturas, dados.regras, dados.excecoes, reservas, inicio, fim) : []),
    [dados, reservas, inicio, fim, datasOk],
  );
  const anteriores = useMemo(
    () => rondasAnteriores((dados?.rondas ?? []).filter(r => r.id !== rondaId), inicio),
    [dados, rondaId, inicio],
  );
  // As pessoas ativas e, numa quinzena guardada, também quem lá estava.
  const pessoas = useMemo(
    () => (dados?.pessoas ?? []).filter(p => (ronda ? ronda.linhas.some(l => l.pessoa_id === p.id) || p.id in escolhas : p.ativo)),
    [dados, ronda, escolhas],
  );

  const livres = lote.filter(v => v.estado === 'livre');
  const usadas = new Set(Object.values(escolhas).map(e => e.chassis).filter(Boolean));
  const semViatura = pessoas.filter(p => !escolhas[p.id]?.chassis);
  const temProposta = Object.keys(escolhas).length > 0;
  const emFalta = pessoas.length - livres.length;

  /** Viatura pelo chassis: do parque ou, se já saiu, a que ficou guardada na quinzena. */
  const viatura = (chassis: string | null | undefined): Pick<ViaturaLote, 'matricula' | 'descricao' | 'valor'> & { saiu?: boolean } | null => {
    if (!chassis) return null;
    const v = lote.find(x => x.chassis === chassis);
    if (v) return v;
    const l = ronda?.linhas.find(x => x.chassis === chassis);
    return l ? { matricula: l.matricula ?? '', descricao: l.descricao ?? chassis, valor: l.valor, saiu: true } : null;
  };

  const confirmaPerder = () => !alterada || window.confirm('Há alterações por guardar nesta quinzena. Descartar?');

  function aplicarProposta() {
    const fixas = Object.fromEntries([...trancadas].filter(id => id in escolhas).map(id => [id, escolhas[id].chassis]));
    const atual = Object.fromEntries(Object.entries(escolhas).map(([id, e]) => [id, e.chassis]));
    const r = proporDiferente(atual, tentativa, pessoas, lote, anteriores, inicio, fixas);
    if (!r) {
      toast.info(pessoas.every(x => x.id in fixas)
        ? 'Todas as escolhas estão trancadas. Destranca alguma para voltar a propor.'
        : 'Não há outra distribuição igualmente equilibrada. Para mudar, troca à mão.');
      return;
    }
    const p = r.proposta;
    setTentativa(r.tentativa);
    setEscolhas(Object.fromEntries(pessoas.map(x => [x.id, { chassis: p[x.id] ?? null, manual: x.id in fixas ? escolhas[x.id].manual : false }])));
    setAlterada(true);
  }

  /** Escolha à mão: se a viatura já estava com outra pessoa, trocam. */
  function escolher(pessoaId: string, chassis: string | null) {
    setEscolhas(prev => {
      const n = { ...prev };
      const outro = chassis ? Object.keys(prev).find(id => id !== pessoaId && prev[id].chassis === chassis) : undefined;
      if (outro) n[outro] = { chassis: prev[pessoaId]?.chassis ?? null, manual: true };
      n[pessoaId] = { chassis, manual: true };
      return n;
    });
    setTrancadas(prev => new Set(prev).add(pessoaId));
    setAlterada(true);
  }

  const trancar = (id: string) => setTrancadas(prev => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  /** Corre uma alteração na base de dados e recarrega; o que estiver por guardar na quinzena mantém-se. */
  async function executar(f: () => Promise<unknown>, ok?: string): Promise<boolean> {
    setOcupado(true);
    try {
      await f();
      await carregar();
      if (ok) toast.success(ok);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function guardar() {
    if (semViatura.length && !window.confirm(`Ficam sem viatura: ${semViatura.map(p => p.nome).join(', ')}.\n\nGuardar assim?`)) return;
    const linhas: Linha[] = pessoas.map(p => {
      const e = escolhas[p.id];
      const guardada = ronda?.linhas.find(l => l.pessoa_id === p.id && l.chassis === (e?.chassis ?? null));
      const v = viatura(e?.chassis);
      return {
        pessoa_id: p.id, chassis: e?.chassis ?? null, matricula: v?.matricula || null, descricao: v?.descricao ?? null,
        // O valor cristaliza na primeira gravação: mudar um preço no parque não reescreve o histórico.
        valor: guardada?.valor ?? v?.valor ?? 0, manual: e?.manual ?? false,
      };
    });
    await executar(async () => {
      const id = await guardarRonda(rondaId, inicio, fim, notas, linhas);
      setRondaId(id);
      setAlterada(false);
    }, 'Quinzena guardada.');
  }

  async function apagar() {
    if (!ronda || !window.confirm(`Apagar a quinzena de ${fmtDia(ronda.inicio)} a ${fmtDia(ronda.fim)}?\n\nDeixa de contar para o equilíbrio.`)) return;
    const restantes = dados!.rondas.filter(r => r.id !== ronda.id);
    if (await executar(() => apagarRonda(ronda.id), 'Quinzena apagada.')) abrir(null, restantes);
  }

  async function copiar() {
    const txt = textoEquipa(inicio, fim, pessoas.map(p => {
      const v = viatura(escolhas[p.id]?.chassis);
      return { nome: p.nome, viatura: v ? `${v.descricao}${v.matricula ? ` (${v.matricula})` : ''}` : null };
    }));
    try { await navigator.clipboard.writeText(txt); toast.success('Lista copiada, sem valores nem saldos.'); }
    catch { toast.error('Não foi possível copiar.'); }
  }

  if (erro) return <div className="rounded border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">{erro}</div>;
  if (!dados) return <div className="py-16 text-center text-sm text-muted-foreground">A carregar atribuições...</div>;

  const ABAS: [Aba, string][] = [
    ['distribuicao', 'Distribuição'], ['viaturas', `Viaturas (${livres.length} no lote)`],
    ['pessoas', `Pessoas (${dados.pessoas.filter(p => p.ativo).length})`], ['equilibrio', 'Equilíbrio'],
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Secções da atribuição">
        {ABAS.map(([k, l]) => <button key={k} type="button" aria-pressed={aba === k} onClick={() => setAba(k)} className={chip(aba === k)}>{l}</button>)}
      </div>

      {aba === 'distribuicao' && (
        <>
          <div className={cn(cartao, 'space-y-3')}>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Quinzena
                <select className={campo} value={rondaId ?? ''} onChange={e => {
                  if (confirmaPerder()) abrir(dados.rondas.find(r => r.id === e.target.value) ?? null, dados.rondas);
                }}>
                  <option value="">Nova</option>
                  {dados.rondas.map(r => <option key={r.id} value={r.id}>{fmtDia(r.inicio)} a {fmtDia(r.fim)}/{r.fim.slice(0, 4)}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Início
                <input type="date" className={campo} value={inicio} onChange={e => { setInicio(e.target.value); setAlterada(true); }} />
              </label>
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Fim
                <input type="date" className={campo} value={fim} min={inicio} onChange={e => { setFim(e.target.value); setAlterada(true); }} />
              </label>
              <label className="flex min-w-40 flex-1 flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Notas
                <input className={campo} value={notas} onChange={e => { setNotas(e.target.value); setAlterada(true); }} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={ocupado || !datasOk || !pessoas.length} onClick={aplicarProposta}>
                <Shuffle className="h-3.5 w-3.5" />{temProposta ? 'Voltar a propor' : 'Propor distribuição'}
              </button>
              <button type="button" className={cn(btnSecondary, 'disabled:opacity-50')} disabled={ocupado || !datasOk || !temProposta || !alterada} onClick={() => void guardar()}>
                {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}Guardar
              </button>
              <button type="button" className={cn(btnSecondary, 'disabled:opacity-50')} disabled={!temProposta} onClick={() => void copiar()}><Copy className="h-3.5 w-3.5" />Copiar lista</button>
              {ronda && <button type="button" className={btnSecondary} disabled={ocupado} onClick={() => void apagar()}><Trash2 className="h-3.5 w-3.5" />Apagar</button>}
            </div>
            {!datasOk && <p className="text-xs text-destructive">O fim tem de ser igual ou posterior ao início.</p>}
            {agendaFalhou && <p className="text-xs text-destructive">Não foi possível ler a Agenda: os empréstimos a clientes não estão a ser descontados.</p>}
          </div>

          {!dados.rondas.length && (
            <div className={cn(cartao, 'text-xs text-muted-foreground')}>
              <strong className="text-foreground">Sem histórico, todos partem do zero.</strong> Para a rotação compensar o que já aconteceu, regista primeiro as
              quinzenas anteriores: muda as datas, escolhe à mão a viatura que cada pessoa teve e guarda.
            </div>
          )}
          {emFalta > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <strong>{emFalta === 1 ? 'Falta 1 viatura' : `Faltam ${emFalta} viaturas`} para todos levarem carro</strong> ({livres.length} no lote para {pessoas.length} pessoas).
                Inclui mais viaturas ou desativa quem não precisa. Se não, fica sem carro quem tem o saldo mais alto e passa à frente na próxima.{' '}
                <button type="button" className="font-semibold text-primary underline" onClick={() => setAba('viaturas')}>Ver viaturas fora do lote</button>
              </div>
            </div>
          )}

          <div className="overflow-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead><tr className="bg-muted/50 text-muted-foreground">
                <th className={th}>Pessoa</th><th className={th}>Viatura</th><th className={cn(th, 'text-right')}>PVP</th>
                <th className={cn(th, 'text-right')} title={`Diferença acumulada face à média da equipa nas ${JANELA} quinzenas anteriores`}>Saldo anterior</th>
                <th className={th}>Quinzena anterior</th>
              </tr></thead>
              <tbody>
                {pessoas.map(p => {
                  const e = escolhas[p.id];
                  const v = viatura(e?.chassis);
                  const eq = equilibrio(anteriores, p.id);
                  const ha = e?.chassis ? repetida(anteriores, p.id, e.chassis) : null;
                  const l = lote.find(x => x.chassis === e?.chassis);
                  const presa = trancadas.has(p.id);
                  return (
                    <tr key={p.id} className="border-b border-border/50">
                      <td className={cn(td, 'font-semibold')}>{p.nome}</td>
                      <td className={td}>
                        <div className="flex items-center gap-1.5">
                          <select aria-label={`Viatura de ${p.nome}`} className={cn(campo, 'w-64')} value={e?.chassis ?? ''} onChange={ev => escolher(p.id, ev.target.value || null)}>
                            <option value="">Sem viatura</option>
                            {v?.saiu && <option value={e!.chassis!}>{v.descricao} · {v.matricula} (saiu do parque)</option>}
                            <optgroup label="No lote">
                              {livres.map(x => <option key={x.chassis} value={x.chassis}>{x.descricao} · {x.matricula}{usadas.has(x.chassis) && x.chassis !== e?.chassis ? ' (trocar)' : ''}</option>)}
                            </optgroup>
                            <optgroup label="Fora do lote">
                              {lote.filter(x => x.estado !== 'livre').map(x => <option key={x.chassis} value={x.chassis}>{x.descricao} · {x.matricula} ({x.motivo})</option>)}
                            </optgroup>
                          </select>
                          <button type="button" aria-pressed={presa} aria-label={`${presa ? 'Destrancar' : 'Trancar'} ${p.nome}`}
                            title={presa ? 'Trancada: "Voltar a propor" não mexe nesta escolha' : 'Trancar esta escolha'}
                            disabled={!e} onClick={() => trancar(p.id)}
                            className={cn('rounded-md p-1.5 disabled:opacity-30', presa ? 'text-primary' : 'text-muted-foreground/50 hover:text-foreground')}>
                            {presa ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                          </button>
                          {e?.manual && <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">À mão</span>}
                          {ha && <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">Repete (há {ha} {ha === 1 ? 'quinzena' : 'quinzenas'})</span>}
                          {l?.avisos.map(a => <span key={a} className="text-[10px] text-muted-foreground">{a}</span>)}
                        </div>
                      </td>
                      <td className={cn(td, 'text-right')}>{v ? `${eur0(v.valor)}${l?.estimado ? ' *' : ''}` : '—'}</td>
                      <td className={cn(td, 'text-right font-semibold', eq.saldo < 0 ? 'text-red-600 dark:text-red-400' : eq.saldo > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>
                        {eq.quinzenas ? saldoTxt(eq.saldo) : '—'}
                      </td>
                      <td className={cn(td, 'text-muted-foreground')}>{eq.ultima ? eq.ultima.descricao ?? 'Sem viatura' : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!pessoas.length && <div className="py-10 text-center text-xs text-muted-foreground">Sem pessoas ativas. Acrescenta-as em "Pessoas".</div>}
          </div>
          <p className="text-[11px] text-muted-foreground">
            A proposta dá as viaturas de maior PVP a quem tem o saldo mais baixo e evita repetir viaturas das últimas {JANELA} quinzenas. "Voltar a propor" dá uma alternativa: só troca a ordem de pessoas com saldos a menos de {eur0(TOLERANCIA)} de diferença.
            {lote.some(v => v.estimado) && ' * Sem preço no parque: usa a mediana.'}
            {temProposta && livres.some(v => !usadas.has(v.chassis)) && <> Por atribuir: {livres.filter(v => !usadas.has(v.chassis)).map(v => v.descricao).join(', ')}.</>}
          </p>
        </>
      )}

      {aba === 'viaturas' && <Viaturas dados={dados} lote={lote} ocupado={ocupado} executar={executar} />}
      {aba === 'pessoas' && <Pessoas dados={dados} ocupado={ocupado} executar={executar} />}
      {aba === 'equilibrio' && <TabelaEquilibrio dados={dados} />}
    </div>
  );
}

type Executar = (f: () => Promise<unknown>, ok?: string) => Promise<boolean>;

function Viaturas({ dados, lote, ocupado, executar }: { dados: DadosAtribuicao; lote: ViaturaLote[]; ocupado: boolean; executar: Executar }) {
  const [tipo, setTipo] = useState<TipoRegra>('modelo');
  const [valor, setValor] = useState('');
  const limpo = tipo === 'valor_max' ? valor.replace(/[^\d]/g, '') : valor.trim();
  const mudar = (v: ViaturaLote, e: Excecao | null) => void executar(() => gravarExcecao(v.chassis, e));
  return (
    <>
      <div className={cn(cartao, 'space-y-2')}>
        <h2 className="text-xs font-bold">Ficam sempre de fora</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {dados.regras.map(r => (
            <span key={r.id} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-1 text-[11px] font-semibold">
              {textoRegra(r)}
              <button type="button" aria-label={`Remover regra ${textoRegra(r)}`} disabled={ocupado} onClick={() => void executar(() => apagarRegra(r.id))} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3 w-3" /></button>
            </span>
          ))}
          {!dados.regras.length && <span className="text-xs text-muted-foreground">Sem regras: todas as demos entram no lote.</span>}
        </div>
        <form className="flex flex-wrap gap-2" onSubmit={e => {
          e.preventDefault();
          if (limpo) void executar(() => adicionarRegra(tipo, limpo)).then(ok => { if (ok) setValor(''); });
        }}>
          <select aria-label="Tipo de regra" className={campo} value={tipo} onChange={e => setTipo(e.target.value as TipoRegra)}>
            <option value="modelo">Modelo ou versão</option><option value="tipologia">Tipologia</option><option value="valor_max">PVP acima de</option>
          </select>
          <input aria-label="Valor da regra" className={campo} value={valor} onChange={e => setValor(e.target.value)}
            placeholder={tipo === 'modelo' ? 'X7' : tipo === 'tipologia' ? 'M' : '100000'} inputMode={tipo === 'valor_max' ? 'numeric' : undefined} />
          <button type="submit" className={btnGhost} disabled={ocupado || !limpo}><Plus className="h-3 w-3" />Adicionar regra</button>
        </form>
      </div>
      <div className="overflow-auto rounded-lg border border-border">
        <table className="w-full text-xs">
          <thead><tr className="bg-muted/50 text-muted-foreground">
            <th className={th}>Viatura</th><th className={th}>Matrícula</th><th className={cn(th, 'text-right')}>PVP</th><th className={th}>Situação</th><th className={th}>Lote</th>
          </tr></thead>
          <tbody>
            {lote.map(v => (
              <tr key={v.chassis} className={cn('border-b border-border/50', v.estado !== 'livre' && 'bg-muted/30')}>
                <td className={cn(td, 'font-semibold')}>{v.descricao}</td>
                <td className={cn(td, 'font-mono')}>{v.matricula || '—'}</td>
                <td className={cn(td, 'text-right')}>{eur0(v.valor)}{v.estimado && ' *'}</td>
                <td className={cn(td, 'text-muted-foreground')}>{[v.motivo ?? (v.excecao === 'dentro' ? 'Incluída à mão' : 'No lote'), ...v.avisos].join(' · ')}</td>
                <td className={td}>
                  <div className="flex gap-1" role="group" aria-label={`Lote: ${v.descricao} ${v.matricula}`}>
                    {([[null, 'Regras'], ['dentro', 'Dentro'], ['fora', 'Fora']] as const).map(([k, l]) => (
                      <button key={l} type="button" disabled={ocupado} aria-pressed={v.excecao === k} onClick={() => mudar(v, k)} className={cn(chip(v.excecao === k), 'px-2 py-1')}>{l}</button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lote.length && <div className="py-10 text-center text-xs text-muted-foreground">Sem demos de Aveiro no parque.</div>}
      </div>
      {lote.some(v => v.estimado) && <p className="text-[11px] text-muted-foreground">* Sem preço no parque: usa a mediana das restantes.</p>}
    </>
  );
}

function Pessoas({ dados, ocupado, executar }: { dados: DadosAtribuicao; ocupado: boolean; executar: Executar }) {
  const [nome, setNome] = useState('');
  return (
    <div className={cn(cartao, 'space-y-3')}>
      <p className="text-xs text-muted-foreground">Quem recebe viatura. Não precisa de conta na plataforma. Desativar tira a pessoa das próximas quinzenas e mantém o histórico.</p>
      <form className="flex flex-wrap gap-2" onSubmit={e => {
        e.preventDefault();
        if (nome.trim()) void executar(() => adicionarPessoa(nome)).then(ok => { if (ok) setNome(''); });
      }}>
        <input aria-label="Nome da pessoa" className={campo} value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome" />
        <button type="submit" className={btnGhost} disabled={ocupado || !nome.trim()}><Plus className="h-3 w-3" />Adicionar pessoa</button>
      </form>
      <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {dados.pessoas.map(p => (
          <li key={p.id}>
            <label className={cn('flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-semibold', !p.ativo && 'text-muted-foreground')}>
              <input type="checkbox" checked={p.ativo} disabled={ocupado} onChange={e => void executar(() => ativarPessoa(p.id, e.target.checked))} />
              {p.nome}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** O que cada pessoa teve nas últimas quinzenas guardadas (inclui a mais recente). */
function TabelaEquilibrio({ dados }: { dados: DadosAtribuicao }) {
  const ultimas = rondasAnteriores(dados.rondas, '9999-12-31');
  const linhas = dados.pessoas.map(p => ({ p, eq: equilibrio(ultimas, p.id) })).filter(x => x.eq.quinzenas > 0)
    .sort((a, b) => a.eq.saldo - b.eq.saldo);
  if (!linhas.length) return <div className={cn(cartao, 'py-10 text-center text-xs text-muted-foreground')}>Ainda não há quinzenas guardadas.</div>;
  return (
    <div className="overflow-auto rounded-lg border border-border">
      <table className="w-full text-xs">
        <thead><tr className="bg-muted/50 text-muted-foreground">
          <th className={th}>Pessoa</th><th className={cn(th, 'text-right')}>Saldo</th><th className={cn(th, 'text-right')}>PVP médio</th>
          <th className={cn(th, 'text-right')}>Sem viatura</th><th className={cn(th, 'text-right')} title="Vezes em que a viatura foi escolhida à mão">À mão</th>
          {ultimas.map(r => <th key={r.id} className={th}>{fmtDia(r.inicio)}</th>)}
        </tr></thead>
        <tbody>
          {linhas.map(({ p, eq }) => (
            <tr key={p.id} className="border-b border-border/50">
              <td className={cn(td, 'font-semibold')}>{p.nome}</td>
              <td className={cn(td, 'text-right font-semibold', eq.saldo < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>{saldoTxt(eq.saldo)}</td>
              <td className={cn(td, 'text-right')}>{eur0(eq.media)}</td>
              <td className={cn(td, 'text-right')}>{eq.semViatura}</td>
              <td className={cn(td, 'text-right')}>{eq.manuais}</td>
              {ultimas.map(r => {
                const l = r.linhas.find(x => x.pessoa_id === p.id);
                return <td key={r.id} className={cn(td, 'text-muted-foreground')}>{l ? l.descricao ?? 'Sem viatura' : '—'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
