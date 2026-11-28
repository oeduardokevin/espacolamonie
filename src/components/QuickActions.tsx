import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CalendarClock, DollarSign, FileText, Plus, Receipt, Users, type LucideIcon } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";

type Action = {
  label: string;
  icon: LucideIcon;
  color: string;
  bg: string;
  run: (navigate: ReturnType<typeof useNavigate>) => void;
};

const ACTIONS: Action[] = [
  { label: "Novo Cliente", icon: Users, color: "#2563EB", bg: "#EFF6FF", run: (n) => n("/admin/clients?new=1") },
  { label: "Agendar Visita", icon: CalendarClock, color: "#0D9488", bg: "#ECFDF5", run: (n) => n("/admin/visits?new=1") },
  { label: "Novo Contrato", icon: FileText, color: "#16A34A", bg: "#F0FDF4", run: (n) => n("/admin/contracts?new=1") },
  { label: "Novo Orçamento", icon: Receipt, color: "#D97706", bg: "#FFFBEB", run: (n) => n("/admin/budgets?new=1") },
  { label: "Lançamento Financeiro", icon: DollarSign, color: "#EA580C", bg: "#FFF7ED", run: (n) => n("/admin/financial?action=new") },
];

export default function QuickActions() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => { setOpen(false); }, [location.pathname]);

  const primaryByRoute: Record<string, string> = {
    "/admin/clients": "Novo Cliente",
    "/admin/visits": "Agendar Visita",
    "/admin/contracts": "Novo Contrato",
    "/admin/budgets": "Novo Orçamento",
    "/admin/financial": "Lançamento Financeiro",
  };
  const mobilePrimary = ACTIONS.find((action) => action.label === primaryByRoute[location.pathname]);

  const handlePrimaryClick = () => {
    if (isMobile && mobilePrimary) {
      mobilePrimary.run(navigate);
      return;
    }
    setOpen((p) => !p);
  };

  if (isMobile && !mobilePrimary) return null;

  return (
    <div ref={ref} className="fixed bottom-6 right-6 z-[60] flex flex-col items-end gap-3">
      {open && (
        <div className="flex flex-col gap-2 mb-1">
          {ACTIONS.map((action, i) => {
            const Icon = action.icon;
            return (
              <div
                key={action.label}
                className="flex items-center gap-3 cursor-pointer group"
                style={{ animation: `slideInRight 0.15s ease ${i * 0.04}s both` }}
                onClick={() => { action.run(navigate); setOpen(false); }}
              >
                <span
                  className="px-3 py-1.5 rounded-xl text-xs font-bold shadow-md whitespace-nowrap"
                  style={{ background: "white", color: "#344054", boxShadow: "0 2px 8px rgba(0,0,0,0.12)" }}
                >
                  {action.label}
                </span>
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-md transition-transform group-hover:scale-110"
                  style={{ background: action.bg, boxShadow: `0 4px 12px ${action.color}30` }}
                >
                  <Icon size={20} color={action.color} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <button
        onClick={handlePrimaryClick}
        className="w-14 h-14 rounded-2xl flex items-center justify-center text-white transition-all hover:scale-105 active:scale-95"
        style={{
          position: isMobile ? "fixed" : undefined,
          right: isMobile ? 16 : undefined,
          bottom: isMobile ? "calc(var(--safe-bottom) + var(--mobile-bottom-h) + 16px)" : undefined,
          background: open ? "#344054" : "linear-gradient(135deg, var(--fc-primary), var(--fc-green-lt, #2D7A50))",
          boxShadow: open ? "0 4px 20px rgba(52,64,84,0.35)" : "0 4px 20px rgba(31,77,58,0.35)",
          transition: "all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)",
        }}
        title="Ações rápidas"
        aria-label="Ações rápidas"
      >
        <div style={{ transform: open ? "rotate(45deg)" : "rotate(0deg)", transition: "transform 0.2s ease" }}>
          <Plus size={24} strokeWidth={2.5} />
        </div>
      </button>

      {open && (
        <button
          className="fixed inset-0 -z-10"
          style={{ background: "rgba(0,0,0,0.15)", backdropFilter: "blur(2px)" }}
          onClick={() => setOpen(false)}
          aria-label="Fechar ações rápidas"
          tabIndex={-1}
        />
      )}

      <style>{`
        @keyframes slideInRight {
          from { opacity: 0; transform: translateX(20px) scale(0.9); }
          to { opacity: 1; transform: translateX(0) scale(1); }
        }
      `}</style>
    </div>
  );
}
