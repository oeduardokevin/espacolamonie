import { Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  Building2,
  Calendar,
  Droplets,
  FileText,
  Megaphone,
  Settings,
  Sparkles,
  Sun,
  Ticket,
  Truck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

type MoreItem = {
  to: string;
  label: string;
  icon: LucideIcon;
};

const moreItems: MoreItem[] = [
  { to: "/admin/hoje",         label: "Hoje",           icon: Sun },
  { to: "/admin/agenda",       label: "Agenda",         icon: Calendar },
  { to: "/admin/budgets",      label: "Orçamentos",     icon: FileText },
  { to: "/admin/financial",    label: "Financeiro",     icon: Wallet },
  { to: "/admin/marketing",    label: "Marketing",      icon: Megaphone },
  { to: "/admin/cupons",       label: "Cupons",         icon: Ticket },
  { to: "/admin/influencers",  label: "Influenciadores", icon: Sparkles },
  { to: "/admin/prospeccao",   label: "Prospecção",     icon: Building2 },
  { to: "/admin/reports",      label: "Relatórios",     icon: BarChart3 },
  { to: "/admin/settings",     label: "Configurações",  icon: Settings },
];

export default function MobileMoreMenu({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { pathname } = useLocation();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] md:hidden">
      <button
        className="absolute inset-0 bg-black/25 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Fechar menu"
      />
      <div
        className="absolute inset-x-0 bottom-0 rounded-t-[28px] border border-border bg-white shadow-2xl"
        style={{
          paddingBottom: "calc(var(--safe-bottom) + var(--mobile-bottom-h) + 12px)",
        }}
      >
        <div className="flex justify-center pt-2 pb-1">
          <div className="h-1 w-10 rounded-full bg-border" />
        </div>
        <div className="flex items-center justify-between px-5 py-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              Mais opções
            </p>
            <h2 className="text-lg font-extrabold" style={{ color: "var(--fc-text-900)" }}>
              Navegação
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-muted text-muted-foreground"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 px-4 pb-3">
          {moreItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onClose}
                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3 text-center text-[12px] font-semibold transition-colors"
                style={{ color: active ? "var(--fc-primary)" : "var(--fc-text-600)" }}
              >
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-2xl"
                  style={{
                    background: active ? "var(--fc-primary-lt)" : "var(--fc-bg)",
                    color: active ? "var(--fc-primary)" : "var(--fc-text-500)",
                  }}
                >
                  <Icon size={20} />
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
