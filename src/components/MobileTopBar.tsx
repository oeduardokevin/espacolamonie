import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut, Settings } from "lucide-react";
import NotificationCenter from "@/components/NotificationCenter";
import GlobalSearch from "@/components/GlobalSearch";
import { useAuth } from "@/hooks/useAuth";
import { useState } from "react";

const PAGE_TITLES: Record<string, string> = {
  "/admin": "",
  "/admin/clients": "Clientes",
  "/admin/contracts": "Contratos",
  "/admin/financial": "Financeiro",
  "/admin/financial-ai": "Financeiro IA",
  "/admin/agenda": "Agenda",
  "/admin/reports": "Relatórios",
  "/admin/visits": "Visitas",
  "/admin/settings": "Configurações",
  "/admin/budgets": "Orçamentos",
  "/admin/marketing": "Marketing",
  "/admin/suppliers": "Fornecedores",
  "/admin/day-use": "Day Use",
};

const MAIN_TABS = ["/admin", "/admin/clients", "/admin/contracts"];

export default function MobileTopBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);

  const title = PAGE_TITLES[pathname] ?? "Espaço Lamoniê";
  const isMainTab = MAIN_TABS.includes(pathname);

  const fullName = (user?.user_metadata?.full_name as string) || "";
  const initials = fullName.trim()
    ? fullName.trim().split(/\s+/).slice(0, 2).map((w: string) => w[0].toUpperCase()).join("")
    : (user?.email?.[0] || "L").toUpperCase();
  const displayName = fullName.trim().split(/\s+/)[0] || user?.email?.split("@")[0] || "Usuário";

  return (
    <>
      <header
        className="fixed top-0 left-0 right-0 z-50 md:hidden border-b border-border bg-card/95 backdrop-blur-lg"
        style={{
          paddingTop: "var(--safe-top)",
          height: "calc(var(--safe-top) + var(--mobile-header-h))",
        }}
      >
        <div
          className="flex items-center gap-3 px-4"
          style={{ height: "var(--mobile-header-h)" }}
        >
          {isMainTab ? (
            <span
              className="text-base font-bold tracking-tight truncate flex-1"
              style={{ color: "var(--fc-text-900)", fontFamily: "var(--font-display)" }}
            >
              {pathname === "/admin" ? "Espaço Lamoniê" : title}
            </span>
          ) : (
            <>
              <button
                onClick={() => navigate(-1)}
                className="flex items-center justify-center w-10 h-10 -ml-1 rounded-xl text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft size={22} />
              </button>
              <h1
                className="text-base font-semibold tracking-tight truncate flex-1"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {title}
              </h1>
            </>
          )}

          <GlobalSearch variant="icon" />
          <NotificationCenter />

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm"
            style={{ background: "linear-gradient(135deg, #5B50F0, #7A5AF8)" }}
            aria-label="Abrir perfil"
          >
            {initials}
          </button>
        </div>
      </header>

      {profileOpen && (
        <div className="fixed inset-0 z-[90] md:hidden">
          <button
            className="absolute inset-0 bg-black/25 backdrop-blur-[3px]"
            onClick={() => setProfileOpen(false)}
            aria-label="Fechar perfil"
          />
          <div
            className="absolute right-3 left-3 rounded-3xl border p-4 shadow-2xl"
            style={{
              top: "calc(var(--safe-top) + var(--mobile-header-h) + 10px)",
              background: "var(--fc-surface)",
              borderColor: "var(--fc-border)",
            }}
          >
            <div
              className="flex items-center gap-3 pb-4"
              style={{ borderBottom: "1px solid var(--fc-border)" }}
            >
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                style={{ background: "linear-gradient(135deg, #5B50F0, #7A5AF8)" }}
              >
                {initials}
              </div>
              <div className="min-w-0">
                <p className="font-bold truncate" style={{ color: "var(--fc-text-900)" }}>
                  {displayName}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {user?.email || "Espaço Lamoniê"}
                </p>
              </div>
            </div>

            <div className="grid gap-1 pt-3">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  navigate("/admin/settings");
                }}
                className="flex h-12 items-center gap-3 rounded-2xl px-3 text-sm font-semibold hover:bg-muted transition-colors"
                style={{ color: "var(--fc-text-700)" }}
              >
                <Settings size={18} />
                Configurações
              </button>
              <button
                type="button"
                onClick={async () => {
                  setProfileOpen(false);
                  await signOut();
                  navigate("/auth", { replace: true });
                }}
                className="flex h-12 items-center gap-3 rounded-2xl px-3 text-sm font-semibold text-destructive hover:bg-destructive/10 transition-colors"
              >
                <LogOut size={18} />
                Sair da conta
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
