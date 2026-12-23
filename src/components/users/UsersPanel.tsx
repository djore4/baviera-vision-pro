import { useMemo, useState } from 'react';
import {
  UserPlus, Loader2, Trash2, KeyRound, Search, Copy, Check, Eye, EyeOff, Wand2,
  ArrowUp, ArrowDown, ArrowUpDown, AlertTriangle, ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { usePermissions } from '@/contexts/PermissionsContext';
import { createUser, updateUser, deleteUser, AdminError, nivelDaFuncao, PERMISSION_TABS, avisoMudancaEquipa, tabsPerdidosAoMudarEquipa, type AppRole, type AppUser } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { generatePassword } from '@/lib/password';
import { locaisDoGrupo, locaisDoPerfil } from '@/lib/locations';
import { LocaisPicker } from '@/components/users/LocaisPicker';
import { UserAccessMatrix } from '@/components/users/UserAccessMatrix';
import { EQUIPAS, equipaDe, equipaDeduzida, isEquipa } from '@/lib/cartao-go';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const SEM_FUNCAO = 'Sem função';
const ALL = '__all__';

const initialsOf = (u: AppUser) => {
  const base = (u.nome || u.email || '?').trim();
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

type SortKey = 'nome' | 'perfil';

export function UsersPanel({
  users, loading, roleNames, roles = [], onChanged,
}: {
  users: AppUser[]; loading: boolean; roleNames: string[]; roles?: AppRole[]; onChanged: () => Promise<void>;
}) {
  const { me, setViewAs } = usePermissions();
  const navigate = useNavigate();
  const comLocais = locaisDoGrupo().length > 0;
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>(ALL);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'nome', dir: 'asc' });
  const [soSemLocal, setSoSemLocal] = useState(false);
  const [busyId, setBusyId] = useState<string | number | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [pwTarget, setPwTarget] = useState<AppUser | null>(null);
  const [delTarget, setDelTarget] = useState<AppUser | null>(null);
  const [aberta, setAberta] = useState<AppUser | null>(null);

  // Quem tem local e, nesse(s) local(is), a função só abre o End-of-Term (nenhum outro tab da matriz).
  const soEot = (u: AppUser) => {
    const r = roles.find(x => x.name === u.perfil);
    const locais = locaisDoPerfil(u.local);
    if (!r || r.is_admin || locais.length === 0) return false;
    const nivel = (tab: string) => nivelDaFuncao(r, locais, tab, { equipa: u.equipa });
    return nivel('end-of-term') !== 'none' && !PERMISSION_TABS.some(t => t.key !== 'end-of-term' && nivel(t.key) !== 'none');
  };
  const semLocal = (u: AppUser) => locaisDoPerfil(u.local).length === 0;
  const roleOf = (u: AppUser) => (u.perfil && u.perfil.trim()) || SEM_FUNCAO;

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    users.forEach(u => m.set(roleOf(u), (m.get(roleOf(u)) ?? 0) + 1));
    return m;
  }, [users]);

  const filterRoles = useMemo(
    () => [...counts.keys()].sort((a, b) =>
      a === SEM_FUNCAO ? 1 : b === SEM_FUNCAO ? -1 : a.localeCompare(b, 'pt', { sensitivity: 'base' })),
    [counts],
  );

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = users.filter(u => {
      if (roleFilter !== ALL && roleOf(u) !== roleFilter) return false;
      if (soSemLocal && !semLocal(u)) return false;
      if (term && !`${u.nome ?? ''} ${u.email ?? ''}`.toLowerCase().includes(term)) return false;
      return true;
    });
    const mul = sort.dir === 'asc' ? 1 : -1;
    const nameOf = (u: AppUser) => u.nome || u.email || '';
    return list.sort((a, b) => {
      const primary = sort.key === 'nome'
        ? nameOf(a).localeCompare(nameOf(b), 'pt', { sensitivity: 'base' })
        : roleOf(a).localeCompare(roleOf(b), 'pt', { sensitivity: 'base' });
      if (primary !== 0) return primary * mul;
      return nameOf(a).localeCompare(nameOf(b), 'pt', { sensitivity: 'base' });
    });
  }, [users, q, roleFilter, soSemLocal, sort]);

  const toggleSort = (key: SortKey) =>
    setSort(prev => prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' });

  const handleRoleChange = async (u: AppUser, newRole: string) => {
    setBusyId(u.id);
    try {
      await updateUser(u.id, { perfil: newRole });
      toast.success(`${u.nome || u.email} → ${newRole}`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível atualizar.');
    } finally { setBusyId(null); }
  };

  const handleEquipaChange = async (u: AppUser, v: string) => {
    const para = isEquipa(v) ? v : null;
    const perdidos = tabsPerdidosAoMudarEquipa(roles.find(x => x.name === u.perfil), locaisDoPerfil(u.local), u.equipa, para);
    const aviso = avisoMudancaEquipa(u.nome || u.email || 'esta conta', perdidos, para);
    if (aviso && !window.confirm(aviso)) return;
    setBusyId(u.id);
    try {
      await updateUser(u.id, { equipa: isEquipa(v) ? v : null });
      toast.success(`${u.nome || u.email} → ${isEquipa(v) ? v : 'sem equipa definida'}`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível atualizar.');
    } finally { setBusyId(null); }
  };

  const handleLocaisChange = async (u: AppUser, locais: string[]) => {
    // Toda a conta tem de ter pelo menos um local (só se aplica a instalações com locais configurados).
    if (comLocais && locais.length === 0) { toast.error('Cada conta precisa de pelo menos um local.'); return; }
    setBusyId(u.id);
    try {
      await updateUser(u.id, { local: locais.length ? locais : null });
      toast.success(`${u.nome || u.email} → ${locais.length ? locais.join(', ') : 'todos os locais'}`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível atualizar.');
    } finally { setBusyId(null); }
  };

  const confirmDelete = async () => {
    const u = delTarget;
    if (!u) return;
    setBusyId(u.id);
    try {
      await deleteUser(u.id);
      toast.success('Utilizador eliminado.');
      setDelTarget(null);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível eliminar.');
    } finally { setBusyId(null); }
  };

  const semFuncao = counts.get(SEM_FUNCAO) ?? 0;
  const nSemLocal = comLocais ? users.filter(semLocal).length : 0;

  return (
    <div className="space-y-3">
      {/* Barra de ferramentas */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Procurar por nome ou email…" className="pl-8 h-9" />
        </div>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="h-9 sm:w-[220px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as funções ({users.length})</SelectItem>
            {filterRoles.map(r => <SelectItem key={r} value={r}>{r} ({counts.get(r)})</SelectItem>)}
          </SelectContent>
        </Select>
        <Button size="sm" className="h-9 gap-1.5" onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" /> Novo utilizador
        </Button>
      </div>

      {semFuncao > 0 && roleFilter !== SEM_FUNCAO && (
        <button
          type="button" onClick={() => setRoleFilter(SEM_FUNCAO)}
          className="w-full flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-800 dark:text-amber-300 hover:bg-amber-500/15"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {semFuncao} {semFuncao === 1 ? 'conta sem função' : 'contas sem função'} — sem função não há acesso a nenhum tab. Ver.
        </button>
      )}

      {nSemLocal > 0 && (
        <button
          type="button" onClick={() => setSoSemLocal(v => !v)} aria-pressed={soSemLocal}
          className="w-full flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-800 dark:text-amber-300 hover:bg-amber-500/15"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {nSemLocal} {nSemLocal === 1 ? 'conta sem local definido' : 'contas sem local definido'} — todas as contas devem ter local. {soSemLocal ? 'Mostrar todas.' : 'Ver.'}
        </button>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
          <Loader2 className="h-4 w-4 animate-spin" /> A carregar…
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <SortTh label="Utilizador" k="nome" sort={sort} onSort={toggleSort} />
                  <SortTh label="Função" k="perfil" sort={sort} onSort={toggleSort} />
                  {comLocais && <th className="px-3 py-2 font-medium">Locais</th>}
                  <th className="px-3 py-2 font-medium">Equipa</th>
                  <th className="px-3 py-2 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr><td colSpan={comLocais ? 5 : 4} className="py-10 text-center text-sm text-muted-foreground">Nenhum utilizador corresponde à pesquisa.</td></tr>
                )}
                {visible.map(u => {
                  const isMe = !!me?.email && u.email?.toLowerCase() === me.email.toLowerCase();
                  const noRole = roleOf(u) === SEM_FUNCAO;
                  return (
                    <tr key={u.id} className="border-b border-border/60 last:border-0 hover:bg-muted/20">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button type="button" onClick={() => setAberta(u)}
                            aria-label={`Ver os acessos de ${u.nome || u.email}`} title="Ver o que esta conta pode fazer"
                            className="grid place-items-center h-7 w-7 shrink-0 rounded hover:bg-accent text-muted-foreground">
                            <ShieldCheck className="h-4 w-4" />
                          </button>
                          <span className="grid place-items-center h-8 w-8 rounded-full bg-primary/10 text-primary text-[11px] font-bold shrink-0">{initialsOf(u)}</span>
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {u.nome || '—'}{soEot(u) && <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300" title="Nos locais desta conta, a função só dá acesso ao End-of-Term. Ajusta a matriz do local em Funções.">só End-of-Term</span>}{isMe && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">tu</span>}
                            </div>
                            <div className="text-xs text-muted-foreground truncate">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <Select value={u.perfil ?? ''} onValueChange={v => handleRoleChange(u, v)} disabled={busyId === u.id}>
                          <SelectTrigger className={cn('h-8 w-[170px]', noRole && 'border-amber-500/60')}><SelectValue placeholder={SEM_FUNCAO} /></SelectTrigger>
                          <SelectContent>
                            {roleNames.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </td>
                      {comLocais && (
                        <td className="px-3 py-2">
                          <LocaisPicker value={locaisDoPerfil(u.local)} onChange={l => handleLocaisChange(u, l)} disabled={busyId === u.id}
                            className={cn('w-[170px]', semLocal(u) && 'border-amber-500/60')} emptyLabel="Definir local" />
                        </td>
                      )}
                      <td className="px-3 py-2">
                        <Select value={isEquipa(u.equipa) ? u.equipa : '__auto'} onValueChange={v => handleEquipaChange(u, v === '__auto' ? '' : v)} disabled={busyId === u.id}>
                          <SelectTrigger className={cn('h-8 w-[140px]', !equipaDe(u) && 'border-amber-500/60')}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__auto">{equipaDeduzida(u) ? `${equipaDeduzida(u)} (deduzida)` : 'Por definir'}</SelectItem>
                            {EQUIPAS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Ver como este utilizador"
                            title={isMe ? 'Já és tu' : 'Ver como este utilizador'}
                            onClick={() => { setViewAs(u.email); navigate('/'); }} disabled={busyId === u.id || isMe || !u.email}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Repor password"
                            onClick={() => setPwTarget(u)} disabled={busyId === u.id}>
                            <KeyRound className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive"
                            title={isMe ? 'Não podes eliminar a tua própria conta' : 'Eliminar'}
                            onClick={() => setDelTarget(u)} disabled={busyId === u.id || isMe}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2 text-[11px] text-muted-foreground border-t border-border/60">{visible.length} de {users.length} contas</div>
        </div>
      )}

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} roleNames={roleNames} onCreated={onChanged} />
      <ResetPasswordDialog target={pwTarget} onClose={() => setPwTarget(null)} />
      <Dialog open={!!aberta} onOpenChange={o => { if (!o) setAberta(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto p-3 sm:p-5">
          <DialogHeader>
            <DialogTitle>Acessos de {aberta?.nome || aberta?.email}</DialogTitle>
            <DialogDescription>O que esta conta pode fazer, tab a tab, e porquê.</DialogDescription>
          </DialogHeader>
          {aberta && <UserAccessMatrix user={aberta} roles={roles} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!delTarget} onOpenChange={o => !o && setDelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar {delTarget?.nome || delTarget?.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              A conta é apagada e o acesso de login é removido. Os dados que esta pessoa registou na plataforma mantêm-se. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={e => { e.preventDefault(); confirmDelete(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {busyId === delTarget?.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SortTh({ label, k, sort, onSort }: {
  label: string; k: SortKey; sort: { key: SortKey; dir: 'asc' | 'desc' }; onSort: (k: SortKey) => void;
}) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className="px-3 py-2 font-medium" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(k)} className={cn('inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground', active && 'text-foreground')}>
        {label}<Icon className={cn('h-3 w-3', !active && 'opacity-40')} />
      </button>
    </th>
  );
}

/* Campo de password com mostrar/ocultar, gerar e copiar. */
function PasswordField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const [show, setShow] = useState(true);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { toast.error('Não foi possível copiar.'); }
  };
  return (
    <div className="flex gap-1.5">
      <Input id={id} type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)}
        placeholder="mín. 6 caracteres" autoComplete="new-password" className="font-mono" />
      <Button type="button" variant="outline" size="icon" onClick={() => setShow(s => !s)} title={show ? 'Ocultar' : 'Mostrar'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
      <Button type="button" variant="outline" size="icon" onClick={() => { onChange(generatePassword()); setShow(true); }} title="Gerar password">
        <Wand2 className="h-4 w-4" />
      </Button>
      <Button type="button" variant="outline" size="icon" onClick={copy} disabled={!value} title="Copiar">
        {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
      </Button>
    </div>
  );
}

function CreateUserDialog({ open, onOpenChange, roleNames, onCreated }: {
  open: boolean; onOpenChange: (v: boolean) => void; roleNames: string[]; onCreated: () => Promise<void>;
}) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [perfil, setPerfil] = useState('');
  const [locais, setLocais] = useState<string[]>([]);
  const [equipa, setEquipa] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string; existing: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const reset = () => { setNome(''); setEmail(''); setPassword(''); setPerfil(''); setLocais([]); setEquipa(''); setCreated(null); setCopied(false); };
  const close = (v: boolean) => { onOpenChange(v); if (!v) reset(); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) { toast.error('Email e password são obrigatórios.'); return; }
    if (!perfil) { toast.error('Escolhe a função.'); return; }
    if (locaisDoGrupo().length > 0 && locais.length === 0) { toast.error('Escolhe pelo menos um local.'); return; }
    if (password.length < 6) { toast.error('A password deve ter pelo menos 6 caracteres.'); return; }
    setSaving(true);
    try {
      const mail = email.trim().toLowerCase();
      const u = await createUser({ nome: nome.trim(), email: mail, password, perfil, local: locais.length ? locais : null, equipa: isEquipa(equipa) ? equipa : null });
      setCreated({ email: mail, password, existing: !!u?.existing_login });
      await onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível criar o utilizador.');
    } finally { setSaving(false); }
  };

  const copyCreds = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(`Email: ${created.email}\nPassword: ${created.password}`);
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { toast.error('Não foi possível copiar.'); }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{created ? 'Utilizador criado' : 'Novo utilizador'}</DialogTitle>
          <DialogDescription>
            {created ? (created.existing
              ? 'Esta pessoa já tinha login (Caetano Sales Force): mantém a password que já usa. O acesso a esta plataforma é independente.'
              : 'Guarda estas credenciais agora: a password não volta a ser mostrada.') : 'Cria a conta de login e atribui a função e os locais.'}
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <>
            <div className="rounded-md border bg-muted/30 p-3 text-sm font-mono space-y-1">
              <div><span className="text-muted-foreground">Email:</span> {created.email}</div>
              {!created.existing && <div><span className="text-muted-foreground">Password:</span> {created.password}</div>}
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              {!created.existing && <Button variant="outline" onClick={copyCreds} className="gap-1.5">
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />} Copiar credenciais
              </Button>}
              <Button onClick={() => close(false)}>Concluir</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="u-nome">Nome</Label>
              <Input id="u-nome" value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome completo" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="u-email">Email</Label>
              <Input id="u-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@empresa.pt" autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label>Função</Label>
              <Select value={perfil} onValueChange={setPerfil}>
                <SelectTrigger><SelectValue placeholder="Escolher função…" /></SelectTrigger>
                <SelectContent>{roleNames.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {locaisDoGrupo().length > 0 && (
              <div className="space-y-1.5">
                <Label>Locais em que opera *</Label>
                <LocaisPicker value={locais} onChange={setLocais} className="h-10" emptyLabel="Escolher local…" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Equipa (Cartão Caetano Go)</Label>
              <Select value={equipa || '__auto'} onValueChange={v => setEquipa(v === '__auto' ? '' : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__auto">Por definir</SelectItem>
                  {EQUIPAS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="u-pass">Password</Label>
              <PasswordField id="u-pass" value={password} onChange={setPassword} />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => close(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Criar utilizador
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ target, onClose }: { target: AppUser | null; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  // Login partilhado com a Sales Force: a reposição também muda o acesso lá; pede confirmação.
  const [shared, setShared] = useState(false);

  const close = () => { onClose(); setPassword(''); setDone(false); setShared(false); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (password.length < 6) { toast.error('A password deve ter pelo menos 6 caracteres.'); return; }
    setSaving(true);
    try {
      await updateUser(target.id, {}, password, shared);   // `shared` só é true depois de confirmado
      setDone(true);
      setShared(false);
      toast.success('Password reposta.');
    } catch (err) {
      if (err instanceof AdminError && err.code === 'shared_login') setShared(true);
      else toast.error(err instanceof Error ? err.message : 'Não foi possível repor a password.');
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={!!target} onOpenChange={o => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Repor password</DialogTitle>
          <DialogDescription>{target?.nome || target?.email}{target?.nome ? ` · ${target.email}` : ''}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="r-pass">Nova password</Label>
            <PasswordField id="r-pass" value={password} onChange={v => { setPassword(v); setDone(false); setShared(false); }} />
            {done && <p className="text-xs text-emerald-600">Reposta. Copia a password e envia-a à pessoa.</p>}
          </div>
          {shared && !done && (
            <div role="alert" className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-100 p-3 text-xs text-amber-950 dark:bg-amber-500/15 dark:text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Este login é <strong>partilhado com a Caetano Sales Force</strong>. Repor a password aqui muda-a
                <strong> nas duas aplicações</strong>, e a pessoa vai precisar da nova password em ambas.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>{done ? 'Fechar' : 'Cancelar'}</Button>
            {!done && (
              <Button type="submit" disabled={saving || !password} className="gap-1.5">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                {shared ? 'Repor nas duas aplicações' : 'Repor'}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
