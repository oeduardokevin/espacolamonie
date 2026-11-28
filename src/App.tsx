import { lazy, Suspense, useEffect, useRef } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import Layout from "@/components/Layout";
import { useAuth } from "@/hooks/useAuth";
import { PushNotificationPrompt } from "@/components/PushNotificationPrompt";
import { captureUtmParams } from "@/lib/utmTracker";

// Lazy-loaded pages
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Today = lazy(() => import("@/pages/Today"));
const Coupons = lazy(() => import("@/pages/Coupons"));
const Clients = lazy(() => import("@/pages/Clients"));
const Contracts = lazy(() => import("@/pages/Contracts"));
const Financial = lazy(() => import("@/pages/Financial"));
const FinancialAI = lazy(() => import("@/pages/FinancialAI"));
const Agenda = lazy(() => import("@/pages/Agenda"));
const Reports = lazy(() => import("@/pages/Reports"));
const Settings = lazy(() => import("@/pages/Settings"));
const Visits = lazy(() => import("@/pages/Visits"));
const Budgets = lazy(() => import("@/pages/Budgets"));
const Marketing = lazy(() => import("@/pages/Marketing"));
const Suppliers = lazy(() => import("@/pages/Suppliers"));
const SignContract = lazy(() => import("@/pages/SignContract"));
const BookVisit = lazy(() => import("@/pages/BookVisit"));
const PublicBooking = lazy(() => import("@/pages/PublicBooking"));
const Reservar = lazy(() => import("@/pages/Reservar"));
const BudgetPublicView = lazy(() => import("@/pages/BudgetPublicView"));
const PaymentSuccess = lazy(() => import("@/pages/PaymentSuccess"));
const PaymentPending = lazy(() => import("@/pages/PaymentPending"));
const PaymentFailure = lazy(() => import("@/pages/PaymentFailure"));
const ClientContractView = lazy(() => import("@/pages/ClientContractView"));
const KeyDeliverySign = lazy(() => import("@/pages/KeyDeliverySign"));
const VisitConfirmation = lazy(() => import("@/pages/VisitConfirmation"));
const BookDayUse = lazy(() => import("@/pages/BookDayUse"));
const Galeria = lazy(() => import("@/pages/Galeria"));
const DayUse = lazy(() => import("@/pages/DayUse"));
const AIAssistant = lazy(() => import("@/pages/AIAssistant"));
const LegalPage = lazy(() => import("@/pages/LegalPage"));
const Auth = lazy(() => import("@/pages/Auth"));
const Portfolio = lazy(() => import("@/pages/Portfolio"));
const ReferrerDashboard = lazy(() => import("@/pages/ReferrerDashboard"));
const Influencers = lazy(() => import("@/pages/Influencers"));
const Prospeccao = lazy(() => import("@/pages/Prospeccao"));
const Metricas = lazy(() => import("@/pages/Metricas"));
const PortfolioAdmin = lazy(() => import("@/pages/PortfolioAdmin"));
const NotFound = lazy(() => import("@/pages/NotFound"));

function PageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

/**
 * PageView a cada troca de rota da SPA.
 *
 * O index.html já dispara o PageView da primeira página, então a primeira
 * execução deste efeito precisa ser ignorada — sem isso todo acesso novo
 * contava dois PageViews e inflava as sessões no Meta.
 */
function MetaPixelPageView() {
  const location = useLocation();
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (typeof (window as any).fbq === "function") {
      (window as any).fbq("track", "PageView");
    }
  }, [location.pathname]);
  return null;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 10,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function AuthLoader() {
  return (
    <div style={{ display: "flex", minHeight: "100dvh", alignItems: "center", justifyContent: "center", background: "#FAF8F4" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
        <div style={{ width: 40, height: 40, borderRadius: "50%", border: "3px solid #E5E7EB", borderTopColor: "#1F4D3A", animation: "spin 0.8s linear infinite" }} />
        <p style={{ fontFamily: "'Poppins', sans-serif", fontSize: 13, color: "#9CA3AF" }}>Carregando...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  // Nota: as notificações em tempo real (useContractNotifications) são montadas
  // uma única vez no Layout — evita canal Realtime duplicado e re-renders extras.
  if (loading) return <AuthLoader />;
  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function AuthRoute() {
  const { user, loading } = useAuth();

  if (loading) return <AuthLoader />;
  if (user) return <Navigate to="/admin" replace />;
  return <Auth />;
}

/** App instalado (atalho iPhone/Android em modo standalone). */
function isStandalonePWA(): boolean {
  try {
    return (
      ("standalone" in window.navigator && (window.navigator as any).standalone === true) ||
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches
    );
  } catch {
    return false;
  }
}

/** Entrada do CRM (usada por /app, /crm e pelo PWA). */
function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <AuthLoader />;
  if (user) return <Navigate to="/admin" replace />;
  return <Navigate to="/auth" replace />;
}

/**
 * Raiz do domínio:
 *  - Visitante no navegador → portfólio público.
 *  - App instalado (PWA/atalho iPhone) → abre direto o CRM (logado → dashboard,
 *    senão → login), nunca o portfólio.
 */
function PublicRoot() {
  if (isStandalonePWA()) return <RootRedirect />;
  return <PublicBooking />;
}

const App = () => {
  useEffect(() => { captureUtmParams(); }, []);
  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <MetaPixelPageView />
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/auth" element={<AuthRoute />} />
            <Route path="/sign" element={<SignContract />} />
            <Route path="/assinar/:slug" element={<SignContract />} />
            <Route path="/agendar-visita" element={<BookVisit />} />
            <Route path="/reservar" element={<Reservar />} />
            <Route path="/galeria" element={<Galeria />} />
            <Route path="/politica-de-privacidade" element={<LegalPage />} />
            <Route path="/termos-de-uso" element={<LegalPage />} />
            <Route path="/exclusao-de-dados" element={<LegalPage />} />
            <Route path="/espaco" element={<Navigate to="/galeria" replace />} />
            {/* Raiz: portfólio para visitantes; CRM para o PWA instalado */}
            <Route path="/" element={<PublicRoot />} />
            <Route path="/indicador/:token" element={<ReferrerDashboard />} />
            <Route path="/app" element={<RootRedirect />} />
            <Route path="/crm" element={<RootRedirect />} />
            <Route path="/orcamento/:token" element={<BudgetPublicView />} />
            <Route path="/pagamento/sucesso" element={<PaymentSuccess />} />
            <Route path="/pagamento/pendente" element={<PaymentPending />} />
            <Route path="/pagamento/falha" element={<PaymentFailure />} />
            <Route path="/contrato/acesso" element={<ClientContractView />} />
            <Route path="/contrato/:slug" element={<ClientContractView />} />
            <Route path="/termo-chaves" element={<KeyDeliverySign />} />
            <Route path="/visita/:slug" element={<VisitConfirmation />} />
            <Route path="/day-use/agendar" element={<BookDayUse />} />
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Suspense fallback={<PageLoader />}>
                      <Routes>
                        <Route path="/" element={<Dashboard />} />
                        <Route path="/hoje" element={<Today />} />
                        <Route path="/cupons" element={<Coupons />} />
                        <Route path="/clients" element={<Clients />} />
                        <Route path="/contracts" element={<Contracts />} />
                        <Route path="/portfolio" element={<PortfolioAdmin />} />
                        <Route path="/financial" element={<Financial />} />
                        <Route path="/financial-ai" element={<Navigate to="/admin/financial" replace />} />
                        <Route path="/agenda" element={<Agenda />} />
                        <Route path="/reports" element={<Reports />} />
                        <Route path="/budgets" element={<Budgets />} />
                        <Route path="/visits" element={<Visits />} />
                        <Route path="/marketing" element={<Marketing />} />
                        <Route path="/influencers" element={<Influencers />} />
                        <Route path="/prospeccao" element={<Prospeccao />} />
                        <Route path="/metricas" element={<Metricas />} />
                        <Route path="/settings" element={<Settings />} />
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </Suspense>
                  </Layout>
                  <PushNotificationPrompt />
                </ProtectedRoute>
              }
            />
            {/* Qualquer rota pública desconhecida cai aqui — inclusive /clube e
                /checkin, removidos. Sem isto a página ficava em branco. */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  );
};

export default App;
