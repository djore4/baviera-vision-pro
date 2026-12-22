import { Link, useLocation } from 'react-router-dom';
import { BarChart3, TrendingUp, Briefcase, Menu, X, Database, CalendarDays, CalendarClock, CalendarRange, Filter, Calculator, Users, Droplets, Building2, Package, UserCog, Archive, Target, Car, CarFront, ClipboardList, Handshake, Lightbulb, ScrollText, Sparkles, ChevronDown, ShieldCheck, CreditCard, BadgeCheck, LayoutDashboard, Wrench, Gauge, Layers, CircleGauge, type LucideIcon } from 'lucide-react';
import { useData } from '@/contexts/DataContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useProspec } from '@/contexts/ProspecContext';
import { AREAS, TABS, ARCHIVED_TAB_KEYS, KAIZEN, isKaizenTab, navAreaFor, navTabOf, veNoMenu, type TabDef } from '@/lib/permissions';
import { useResumoLeadsCme } from '@/hooks/useKaizen';
import { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { InstallBanner } from '@/components/InstallBanner';
import { ViewAsBanner } from '@/components/ViewAsBanner';
import { UserMenu } from '@/components/UserMenu';
import { useIsMobile } from '@/hooks/use-mobile';
import { NotificationBell } from '@/components/NotificationBell';
import { client } from '@/clients';
import { Garland } from '@/components/season/Garland';
import { useSeason } from '@/components/season/SeasonProvider';

/* Ícone por tab (a camada de dados em permissions.ts mantém-se sem deps de UI). */
const TAB_ICONS: Record<string, LucideIcon> = {
  painel: LayoutDashboard,
  cockpit: CircleGauge,
  retails: BarChart3,
  funil: Filter,
  producao: TrendingUp,
  carteira: Briefcase,
  negocio: Layers,
  'end-of-term': CalendarClock,
  'ficha-margem': Calculator,
  kaizen: Gauge,
  vendedores: Users,
  demos: CarFront,
  agenda: CalendarRange,
  prospecao: Target,
  wip: ClipboardList,
  objetivos: Target,
  'funil-vu': Filter,
  angariacao: Handshake,
  stock: Car,
  'escala-vu': CalendarDays,
  lavagem: Droplets,
  instalacoes: Building2,
  produto: Package,
  contratos: Wrench,
  marketing: Sparkles,
  seguros: ShieldCheck,
  ccgo: CreditCard,
  qualidade: BadgeCheck,
  dados: Database,
  arquivo: Archive,
  utilizadores: UserCog,
  sugestoes: Lightbulb,
  logs: ScrollText,
};

/* Definições: área pessoal, fora da matriz de permissões. Abre-se pelo menu do
 * utilizador (canto superior direito); aqui só serve o título do cabeçalho. */
const SETTINGS_PATH = '/definicoes';
const SETTINGS_LABEL = 'DEFINIÇÕES';

const ARCHIVED = new Set(ARCHIVED_TAB_KEYS);

export function AppLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { error } = useData();
  const { canView } = usePermissions();
  const { overdue: prospecOverdue } = useProspec();
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(!isMobile);
  const season = useSeason();

  // Navegação agrupada por área macro. Exclui os tabs arrumados no Arquivo e os
  // que o utilizador não pode ver; áreas sem tabs visíveis não são mostradas.
  // Os sub-tabs do Kaizen (Leads CME, Multas, Escala) aparecem como um só item, no lugar
  // do primeiro deles que a pessoa vê; cada um continua com a sua permissão.
  const sections = AREAS
    .map(area => {
      const visiveis = TABS.filter(t => navAreaFor(t, canView) === area.key && !ARCHIVED.has(t.key) && veNoMenu(t, canView));
      const items: TabDef[] = [];
      for (const t of visiveis) {
        if (!isKaizenTab(t.key)) items.push(t);
        else if (!items.some(i => i.key === KAIZEN.key)) items.push({ ...KAIZEN, area: t.area });
      }
      return { area, items };
    })
    .filter(s => s.items.length > 0);
  // Leads CME atrasadas (do próprio, se for comercial): contador vermelho no Kaizen.
  const leadsResumo = useResumoLeadsCme();
  const kaizenAtrasadas = leadsResumo?.atrasada ?? 0;

  // Secções de área colapsáveis. O estado (áreas recolhidas) é uma conveniência
  // por utilizador — guardado em localStorage, tolerante a falhas. A área que
  // contém a rota ativa é sempre mostrada expandida, para o tab atual não ficar
  // escondido.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('nav.collapsedAreas');
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch { return new Set(); }
  });
  const toggleArea = (key: string) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem('nav.collapsedAreas', JSON.stringify([...next])); } catch { /* ignora */ }
      return next;
    });
  };
  // Uma vista (ex.: /agenda) acende o item do tab pai (Demos); um sub-tab (ex.: /negocio/carteira), o do tab.
  const rotaTab = TABS.find(t => t.path === location.pathname)
    ?? TABS.find(t => location.pathname.startsWith(`${t.path}/`));
  const activeTab = rotaTab ? navTabOf(rotaTab) : undefined;
  const activeArea = activeTab ? navAreaFor(activeTab, canView) : null;

  // Easter egg: clicar no logo várias vezes seguidas faz "vrum".
  const [vroom, setVroom] = useState(false);
  const logoClicks = useRef(0);
  const logoTimer = useRef<number | null>(null);
  const handleLogoClick = () => {
    logoClicks.current += 1;
    if (logoTimer.current) window.clearTimeout(logoTimer.current);
    logoTimer.current = window.setTimeout(() => { logoClicks.current = 0; }, 1200);
    if (logoClicks.current >= 7) {
      logoClicks.current = 0;
      setVroom(true);
      window.setTimeout(() => setVroom(false), 500);
      toast('🏁 Vrum vrum!', { description: 'Este dashboard tem cavalos a mais.' });
    }
  };

  useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location.pathname, isMobile]);

  useEffect(() => {
    setSidebarOpen(!isMobile);
  }, [isMobile]);

  return (
    <div className="min-h-screen flex w-full bg-background">
      {isMobile && sidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-40" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        className={`
          ${isMobile ? 'fixed inset-y-0 left-0 z-50' : 'relative'}
          ${sidebarOpen ? 'w-52' : 'w-0 overflow-hidden'}
          bg-brand-dark flex-shrink-0 flex flex-col transition-all duration-200
        `}
      >
        <div className="px-4 py-5 border-b border-white/10 flex items-center justify-between relative">
          <h1 className="text-lg font-bold tracking-tight text-white whitespace-nowrap flex items-center">
            {client.name}
            <img src={client.logo.src} alt={client.logo.alt} className="h-5 w-5 ml-1.5" />
          </h1>
          {isMobile && (
            <button onClick={() => setSidebarOpen(false)} className="text-white/60 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
          <Garland onDark />
        </div>
        <nav className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-2 py-3 space-y-0.5">
          {sections.map(({ area, items }) => {
            const isAdminArea = area.style === 'admin';
            // A área da rota ativa fica sempre expandida (não esconde o tab atual).
            const isOpen = !collapsed.has(area.key) || activeArea === area.key;
            return (
              <div key={area.key} className="pt-1 first:pt-0">
                <button
                  type="button"
                  onClick={() => toggleArea(area.key)}
                  className={`w-full flex items-center gap-1.5 px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                    isAdminArea ? 'text-amber-400/60 hover:text-amber-400' : 'text-white/35 hover:text-white/70'
                  }`}
                  aria-expanded={isOpen}
                  title={isOpen ? 'Recolher' : 'Expandir'}
                >
                  <ChevronDown className={`h-3 w-3 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
                  {area.label}
                </button>
                {isOpen && items.map(item => {
                  const active = item.key === KAIZEN.key
                    ? !!activeTab && isKaizenTab(activeTab.key)
                    : activeTab?.key === item.key;
                  const Icon = TAB_ICONS[item.key];
                  const badge = item.key === 'prospecao' && prospecOverdue > 0 ? prospecOverdue
                    : item.key === KAIZEN.key && kaizenAtrasadas > 0 ? kaizenAtrasadas
                    : null;
                  const cls = isAdminArea
                    ? (active ? 'bg-amber-500 text-black' : 'text-amber-400/70 hover:text-amber-400 hover:bg-white/5')
                    : (active ? 'bg-brand-primary text-white' : 'text-white/60 hover:text-white hover:bg-white/5');
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded text-sm font-medium transition-colors ${cls}`}
                    >
                      {Icon && <Icon className="h-4 w-4" />}
                      {item.label.toUpperCase()}
                      {badge !== null && (
                        <span className="ml-auto rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold px-1.5 py-0.5 leading-none" title={item.key === KAIZEN.key ? `${badge} lead${badge === 1 ? '' : 's'} CME atrasada${badge === 1 ? '' : 's'}` : `${badge} em atraso`}>
                          {badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="px-4 py-3 border-t border-white/10">
          {season.xmas
            ? <span className="text-[10px] uppercase tracking-[0.25em] text-amber-300/80">Boas Festas</span>
            : <span className="text-[10px] text-white/40 uppercase tracking-wider">{client.tagline}</span>}
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <ViewAsBanner />
        <header className="relative h-11 border-b border-border bg-card flex items-center justify-between px-3 sm:px-4 flex-shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="text-muted-foreground hover:text-foreground">
              {sidebarOpen && !isMobile ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <button onClick={handleLogoClick} className="relative flex-shrink-0" title={client.logo.alt} aria-label={client.logo.alt}>
              <img src={client.logo.src} alt={client.logo.alt} className={`h-8 w-8 ${vroom ? 'animate-vroom' : ''}`} />
            </button>
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {(location.pathname === SETTINGS_PATH ? SETTINGS_LABEL : null)
                || (activeTab && isKaizenTab(activeTab.key) ? KAIZEN.label : activeTab?.label)
                || 'Dashboard'}
            </span>
          </div>
<div className="flex items-center gap-2.5">
            <NotificationBell />
            <UserMenu />
          </div>
          <Garland />
        </header>

        {error && (
          <div className="mx-3 sm:mx-4 mt-2 px-3 py-2 bg-destructive/10 text-destructive text-xs rounded border border-destructive/20">
            {error}
          </div>
        )}

        <main className="flex-1 overflow-auto p-2 sm:p-4">
          {children}
        </main>
      </div>
      <InstallBanner />
    </div>
  );
}
