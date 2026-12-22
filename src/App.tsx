import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { SeasonProvider } from "@/components/season/SeasonProvider";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DataProvider } from "@/contexts/DataContext";
import { RecordEditorProvider } from "@/components/RecordEditor";
import { VuRecordEditorProvider } from "@/components/VuRecordEditor";
import { AppLayout } from "@/components/AppLayout";
import Index from "./pages/Index";
import PainelPage from "./pages/PainelPage";
import CockpitPage from "./pages/CockpitPage";
import DiarioWidgetPage from "./pages/DiarioWidgetPage";
import WidgetDadosPage from "./pages/WidgetDadosPage";
import RetailsPage from "./pages/RetailsPage";
import ProducaoPage from "./pages/ProducaoPage";
import CarteiraPage from "./pages/CarteiraPage";
import NegocioPage from "./pages/NegocioPage";
import { NegocioIndex, NegocioLayout } from "./components/negocio/NegocioLayout";
import PendentesPage from "./pages/PendentesPage";
import MultasPage from "./pages/MultasPage";
import DadosPage from "./pages/DadosPage";
import EscalaPage from "./pages/EscalaPage";
import EscalaRepsolPage from "./pages/EscalaRepsolPage";
import NotFound from "./pages/NotFound";
import FunilPage from "./pages/FunilPage";
import LoginPage from "./pages/LoginPage";
import DatabasePage from "./pages/DatabasePage";
import FichaMargemPage from "./pages/FichaMargemPage";
import DemosPage from "./pages/DemosPage";
import AgendaPage from "./pages/AgendaPage";
import EmprestimosPage from "./pages/EmprestimosPage";
import ObjetivosPage from "./pages/ObjetivosPage";
import VendedoresPage from "./pages/VendedoresPage";
import LavagemPage from "./pages/LavagemPage";
import InstalacoesPage from "./pages/InstalacoesPage";
import ProdutoPage from "./pages/ProdutoPage";
import ContratosPage from "./pages/ContratosPage";
import MarketingPage from "./pages/MarketingPage";
import LeadsCmePage from "./pages/LeadsCmePage";
import BizagiPage from "./pages/BizagiPage";
import SegurosPage from "./pages/SegurosPage";
import CcgoPage from "./pages/CcgoPage";
import QualidadePage from "./pages/QualidadePage";
import SugestoesPage from "./pages/SugestoesPage";
import LogsPage from "./pages/LogsPage";
import { ActivityTracker } from "@/components/ActivityTracker";
import UtilizadoresPage from "./pages/UtilizadoresPage";
import ArquivoPage from "./pages/ArquivoPage";
import DefinicoesPage from "./pages/DefinicoesPage";
import ProspecaoPage from "./pages/ProspecaoPage";
import WipPage from "./pages/WipPage";
import FunilVuPage from "./pages/FunilVuPage";
import AngariacaoPage from "./pages/AngariacaoPage";
import StockPage from "./pages/StockPage";
import EscalaVuPage from "./pages/EscalaVuPage";
import EndOfTermPage from "./pages/EndOfTermPage";
import { EasterEggs } from "@/components/EasterEggs";
import { KaizenIndex, KaizenLayout } from "@/components/kaizen/KaizenLayout";
import { KAIZEN_LEGACY_PATHS } from "@/lib/permissions";
import { PermissionsProvider, RequireTab, usePermissions } from "@/contexts/PermissionsContext";
import { ProspecProvider } from "@/contexts/ProspecContext";
import { useEffect, useState, createContext, useContext } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";

const queryClient = new QueryClient();

interface AuthContextValue {
  session: Session | null;
}

export const AuthContext = createContext<AuthContextValue>({ session: null });
export const useAuth = () => useContext(AuthContext);

function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  if (!session) return <LoginPage />;

  return (
    <AuthContext.Provider value={{ session }}>
      {children}
    </AuthContext.Provider>
  );
}

/* Rota protegida: exige acesso (consulta ou edição) ao tab correspondente. */
const tab = (key: string, node: React.ReactNode) => (
  <RequireTab tab={key}><AppLayout>{node}</AppLayout></RequireTab>
);

/* Tab Demos: quem só tem a vista Agenda (sem o Parque) vai direto para ela. */
function DemosRoute() {
  const { canView } = usePermissions();
  if (!canView('demos') && canView('agenda')) return <Navigate to="/agenda" replace />;
  return tab('demos', <DemosPage />);
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
  <SeasonProvider>
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthGate>
        <PermissionsProvider>
        <DataProvider>
          <RecordEditorProvider>
          <VuRecordEditorProvider>
          <ProspecProvider>
          <EasterEggs />
          <HashRouter>
            <ActivityTracker />
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/painel" element={tab('painel', <PainelPage />)} />
              {/* Protótipo com dados fictícios, só administradores (TabDef.adminOnly). */}
              <Route path="/cockpit" element={tab('cockpit', <CockpitPage />)} />
              {/* Widget do Diário para smartphone: ecrã inteiro, sem o menu da app. */}
              <Route path="/widget/diario" element={<RequireTab tab="painel"><DiarioWidgetPage /></RequireTab>} />
              {/* Dados do widget nativo (app Android): sem interface, aberta em segundo plano. */}
              <Route path="/widget/dados" element={<WidgetDadosPage />} />
              <Route path="/retails" element={tab('retails', <RetailsPage />)} />
              <Route path="/producao" element={tab('producao', <ProducaoPage />)} />
              <Route path="/carteira" element={tab('carteira', <CarteiraPage />)} />
              {/* Negócio VN: Entregas, Funil, Produção e Carteira como sub-tabs. O Funil tem permissão própria. */}
              <Route path="/negocio" element={<NegocioIndex />} />
              <Route path="/negocio/entregas" element={tab('negocio', <NegocioLayout atual="entregas"><NegocioPage /></NegocioLayout>)} />
              <Route path="/negocio/funil" element={tab('funil', <NegocioLayout atual="funil"><FunilPage /></NegocioLayout>)} />
              <Route path="/funil" element={<Navigate to="/negocio/funil" replace />} />
              <Route path="/negocio/producao" element={tab('negocio', <NegocioLayout atual="producao"><ProducaoPage emNegocio /></NegocioLayout>)} />
              <Route path="/negocio/carteira" element={tab('negocio', <NegocioLayout atual="carteira"><CarteiraPage emNegocio /></NegocioLayout>)} />
              <Route path="/end-of-term" element={tab('end-of-term', <EndOfTermPage />)} />
              <Route path="/pendentes" element={tab('pendentes', <PendentesPage />)} />
              {/* Kaizen: Bizagi, Leads CME, Multas, Escala e Performance como sub-tabs (cada um com a sua permissão). */}
              <Route path="/kaizen" element={<KaizenIndex />} />
              <Route path="/kaizen/bizagi" element={tab('bizagi', <KaizenLayout atual="bizagi"><BizagiPage /></KaizenLayout>)} />
              <Route path="/kaizen/leads-cme" element={tab('leads-cme', <KaizenLayout atual="leads-cme"><LeadsCmePage /></KaizenLayout>)} />
              <Route path="/kaizen/multas" element={tab('multas', <KaizenLayout atual="multas"><MultasPage /></KaizenLayout>)} />
              <Route path="/kaizen/vendedores" element={tab('vendedores', <KaizenLayout atual="vendedores"><VendedoresPage /></KaizenLayout>)} />
              <Route path="/kaizen/escala" element={tab('escala', <KaizenLayout atual="escala"><EscalaPage /></KaizenLayout>)} />
              {Object.entries(KAIZEN_LEGACY_PATHS).map(([de, para]) => (
                <Route key={de} path={de} element={<Navigate to={para} replace />} />
              ))}
              <Route path="/escala-repsol" element={tab('escala-repsol', <EscalaRepsolPage />)} />
              <Route path="/ficha-margem" element={tab('ficha-margem', <FichaMargemPage />)} />
              <Route path="/emprestimos" element={tab('emprestimos', <EmprestimosPage />)} />
              <Route path="/dados" element={tab('dados', <DadosPage />)} />
              <Route path="/database" element={tab('database', <DatabasePage />)} />
              <Route path="/demos" element={<DemosRoute />} />
              <Route path="/agenda" element={tab('agenda', <AgendaPage />)} />
              <Route path="/objetivos" element={tab('objetivos', <ObjetivosPage />)} />
              <Route path="/lavagem" element={tab('lavagem', <LavagemPage />)} />
              <Route path="/instalacoes" element={tab('instalacoes', <InstalacoesPage />)} />
              <Route path="/produto" element={tab('produto', <ProdutoPage />)} />
              <Route path="/contratos" element={tab('contratos', <ContratosPage />)} />
              <Route path="/marketing" element={tab('marketing', <MarketingPage />)} />
              <Route path="/seguros" element={tab('seguros', <SegurosPage />)} />
              <Route path="/ccgo" element={tab('ccgo', <CcgoPage />)} />
              <Route path="/qualidade" element={tab('qualidade', <QualidadePage />)} />
              <Route path="/wip" element={tab('wip', <WipPage />)} />
              <Route path="/objetivos-vu" element={<Navigate to="/objetivos" replace />} />
              <Route path="/funil-vu" element={tab('funil-vu', <FunilVuPage />)} />
              <Route path="/angariacao" element={tab('angariacao', <AngariacaoPage />)} />
              <Route path="/stock" element={tab('stock', <StockPage />)} />
              <Route path="/escala-vu" element={tab('escala-vu', <EscalaVuPage />)} />
              <Route path="/arquivo" element={tab('arquivo', <ArquivoPage />)} />
              <Route path="/prospecao" element={tab('prospecao', <ProspecaoPage />)} />
              <Route path="/sugestoes" element={tab('sugestoes', <SugestoesPage />)} />
              <Route path="/logs" element={tab('logs', <LogsPage />)} />
              <Route path="/utilizadores" element={tab('utilizadores', <UtilizadoresPage />)} />
              {/* Definições — pessoal, acessível a qualquer utilizador (fora da matriz de permissões). */}
              <Route path="/definicoes" element={<AppLayout><DefinicoesPage /></AppLayout>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </HashRouter>
          </ProspecProvider>
          </VuRecordEditorProvider>
          </RecordEditorProvider>
        </DataProvider>
        </PermissionsProvider>
      </AuthGate>
    </TooltipProvider>
  </QueryClientProvider>
  </SeasonProvider>
  </ThemeProvider>
);

export default App;
