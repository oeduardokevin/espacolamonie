import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard, Users, FileText, CreditCard, CalendarDays,
  BarChart3, LogOut, Settings, ClipboardCheck, Calculator,
  Megaphone, Truck, Droplets, Sparkles, Images, Sun, Ticket, Building2, LineChart,
} from "lucide-react";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useContractNotifications } from "@/hooks/useContractNotifications";
import logo from "@/assets/logo.png";
import NotificationCenter from "@/components/NotificationCenter";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/use-mobile";
import MobileBottomNav from "@/components/MobileBottomNav";
import MobileTopBar from "@/components/MobileTopBar";
import MobileMoreMenu from "@/components/MobileMoreMenu";
import IOSInstallBanner from "@/components/IOSInstallBanner";
import { supabase } from "@/integrations/supabase/client";
import GlobalSearch from "@/components/GlobalSearch";
import QuickActions from "@/components/QuickActions";
import GoogleDisconnectedBanner from "@/components/GoogleDisconnectedBanner";
import { getAuthUser } from "@/lib/authUser";

const navGroups = [
  {
    label: "Gestão",
    items: [
      { to: "/admin",            label: "Dashboard",    icon: LayoutDashboard },
      { to: "/admin/hoje",       label: "Hoje",         icon: Sun },
      { to: "/admin/clients",    label: "Clientes",     icon: Users },
      { to: "/admin/contracts",  label: "Contratos",    icon: FileText },
      { to: "/admin/budgets",    label: "Orçamentos",   icon: Calculator },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { to: "/admin/financial", label: "Financeiro", icon: CreditCard },
    ],
  },
  {
    label: "Planejamento",
    items: [
      { to: "/admin/agenda",     label: "Agenda",      icon: CalendarDays },
      { to: "/admin/visits",     label: "Visitas",     icon: ClipboardCheck },
      { to: "/admin/marketing",  label: "Marketing",   icon: Megaphone },
      { to: "/admin/cupons",     label: "Cupons & Indicações", icon: Ticket },
      { to: "/admin/influencers", label: "Influenciadores", icon: Sparkles },
      { to: "/admin/prospeccao", label: "Prospecção", icon: Building2 },
      { to: "/admin/reports",    label: "Relatórios",  icon: BarChart3 },
      { to: "/admin/metricas",   label: "Métricas do site", icon: LineChart },
    ],
  },
];

const sidebarVariants = {
  open:   { x: 0,      transition: { type: "spring", stiffness: 400, damping: 40 } },
  closed: { x: "-100%", transition: { type: "spring", stiffness: 400, damping: 40 } },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  const location  = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const { signOut } = useAuth();
  const isMobile  = useIsMobile();
  useContractNotifications();

  // Reset scroll on route change (prevents new page starting mid-scroll)
  useEffect(() => { window.scrollTo({ top: 0, left: 0 }); }, [location.pathname]);

  const [companyName, setCompanyName] = useState("Espaço Lamoniê");

  useEffect(() => {
    const load = async () => {
      try {
        const { data: { user } } = await getAuthUser();
        if (!user) return;
        const { data } = await supabase
          .from("company_settings")
          .select("company_name")
          .eq("user_id", user.id)
          .maybeSingle();
        if (data?.company_name) setCompanyName(data.company_name);
      } catch {}
    };
    load();
  }, []);

  const allItems   = navGroups.flatMap(g => g.items);
  const currentLabel = allItems.find(i => i.to === location.pathname)?.label || "";

  return (
    <div className="flex min-h-screen" style={{ background: "var(--fc-bg)" }}>
      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            key="overlay"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 backdrop-blur-sm md:hidden"
            style={{ background: "rgba(15,17,23,0.40)" }}
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar — desktop sticky, mobile animated drawer */}
      {isMobile ? (
        <motion.aside
          variants={sidebarVariants}
          initial="closed"
          animate={mobileOpen ? "open" : "closed"}
          className="fixed inset-y-0 left-0 z-50 w-[220px] flex flex-col sidebar-gradient"
        >
          <SidebarContent
            companyName={companyName}
            location={location}
            signOut={signOut}
            closeMobile={() => setMobileOpen(false)}
          />
        </motion.aside>
      ) : (
        <aside className="sticky top-0 h-screen w-[220px] shrink-0 flex flex-col sidebar-gradient">
          <SidebarContent
            companyName={companyName}
            location={location}
            signOut={signOut}
            closeMobile={() => {}}
          />
        </aside>
      )}

      {/* Main */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Desktop topbar */}
        <header
          className="hidden md:flex items-center gap-4 px-6 py-3.5 sticky top-0 z-30"
          style={{
            background: "var(--fc-surface)",
            borderBottom: "1px solid var(--fc-border)",
            boxShadow: "var(--fc-shadow-xs)",
          }}
        >
          <h2
            className="text-[13px] font-semibold shrink-0 tracking-tight"
            style={{ color: "var(--fc-text-700)" }}
          >
            {currentLabel}
          </h2>
          <div className="h-5 w-px shrink-0" style={{ background: "var(--fc-border)" }} />
          <div className="flex-1 flex justify-center px-4">
            <GlobalSearch />
          </div>
          <NotificationCenter />
        </header>

        {isMobile && <MobileTopBar />}

        {/* Page */}
        <motion.div
          key={location.pathname}
          // Só opacidade e mais curta: escalar a página inteira a cada troca de
          // tela forçava o iPhone a redesenhar tudo e deixava a navegação pesada.
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className={`max-w-[1440px] flex-1 ${
            isMobile
              ? "px-4 pt-[calc(var(--safe-top)+var(--mobile-header-h)+8px)] pb-[calc(var(--safe-bottom)+var(--mobile-bottom-h)+16px)]"
              : "p-6 md:p-8"
          }`}
        >
          <GoogleDisconnectedBanner />
          {children}
        </motion.div>
      </main>

      {isMobile && <MobileBottomNav onOpenMenu={() => setMoreMenuOpen(true)} />}
      {isMobile && <MobileMoreMenu open={moreMenuOpen} onClose={() => setMoreMenuOpen(false)} />}
      {isMobile && <IOSInstallBanner />}
      <QuickActions />
    </div>
  );
}

/* ─── Sidebar content ─── */
function SidebarContent({
  companyName, location, signOut, closeMobile,
}: {
  companyName: string;
  location: ReturnType<typeof useLocation>;
  signOut: () => void;
  closeMobile: () => void;
}) {
  let idx = 0;

  return (
    <>
      {/* Logo / brand */}
      <div
        className="flex items-center gap-2.5 px-5 py-[18px] shrink-0"
        style={{ borderBottom: "1px solid var(--fc-border)" }}
      >
        <img
          src={logo}
          alt={companyName}
          className="h-9 w-9 rounded-xl object-cover shrink-0"
          style={{ boxShadow: "var(--fc-shadow-sm)" }}
        />
        <span
          className="text-[15px] font-bold truncate leading-tight tracking-[-0.2px]"
          style={{ color: "var(--fc-text-900)", fontFamily: "var(--font-body)" }}
        >
          {companyName}
        </span>
      </div>

      {/* Nav */}
      <nav className="flex-1 min-h-0 px-3 py-4 overflow-y-auto space-y-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p
              className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest"
              style={{ color: "var(--fc-text-300)", fontFamily: "var(--font-body)" }}
            >
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active  = location.pathname === item.to;
                const itemIdx = idx++;
                return (
                  <motion.div
                    key={item.to}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: itemIdx * 0.04, duration: 0.25, ease: "easeOut" }}
                  >
                    <Link
                      to={item.to}
                      onClick={closeMobile}
                      className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[13px] transition-all duration-150 ${
                        active ? "fc-sidebar-active" : "fc-sidebar-inactive"
                      }`}
                      style={{ fontFamily: "var(--font-body)" }}
                    >
                      <item.icon
                        size={16}
                        strokeWidth={active ? 2.2 : 1.8}
                        style={{ color: active ? "var(--fc-sidebar-active-text)" : "var(--fc-text-500)", flexShrink: 0 }}
                      />
                      <span>{item.label}</span>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="shrink-0 px-3 pb-5 pt-2" style={{ borderTop: "1px solid var(--fc-border)" }}>
        <Link
          to="/admin/settings"
          onClick={closeMobile}
          className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[13px] mt-2 transition-all duration-150 ${
            location.pathname === "/admin/settings" ? "fc-sidebar-active" : "fc-sidebar-inactive"
          }`}
          style={{ fontFamily: "var(--font-body)" }}
        >
          <Settings size={16} strokeWidth={1.8} style={{ color: "var(--fc-text-500)", flexShrink: 0 }} />
          <span>Configurações</span>
        </Link>
        <button
          onClick={signOut}
          className="fc-sidebar-inactive flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[13px] transition-all duration-150 mt-0.5"
          style={{ fontFamily: "var(--font-body)" }}
        >
          <LogOut size={16} strokeWidth={1.8} style={{ color: "var(--fc-text-500)", flexShrink: 0 }} />
          <span>Sair</span>
        </button>
        <p
          className="text-[10px] uppercase tracking-[0.18em] mt-4 px-3"
          style={{ color: "var(--fc-text-300)", fontFamily: "var(--font-body)" }}
        >
          {companyName} © {new Date().getFullYear()}
        </p>
      </div>
    </>
  );
}
