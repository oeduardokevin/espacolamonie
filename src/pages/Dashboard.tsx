import { useEffect, useState, useMemo } from "react";
import { motion } from "framer-motion";
import { parseLocalDate, formatDateBR } from "@/lib/dateUtils";
import {
  FileText, CheckCircle, Clock, CalendarDays, TrendingUp, TrendingDown, Wallet,
  Plus, DollarSign, AlertTriangle, ArrowRight, Receipt, Users, MessageCircle, Save, UserRound,
  Bell, Sun, ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { waLink } from "@/lib/contact";
import { getContracts, getClients, getTotalEntries, getTotalExpenses, getBalance, getActivePayments, getManualEntries, getExpenses } from "@/data/store";
import { getVisits } from "@/data/visitStore";
import type { Contract } from "@/types";
import { PAYMENT_STATUS_LABELS, PAYMENT_STATUS_COLORS } from "@/types";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, AreaChart, Area,
} from "recharts";
import { format, parseISO, startOfMonth, subMonths, isBefore, addDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { getAuthUser } from "@/lib/authUser";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Animações leves (tween curto) em vez de molas pesadas em dezenas de elementos —
// evita travar a entrada da home em aparelhos mais simples.
const cardContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.03, delayChildren: 0.02 } },
};
const cardItem = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.26, ease: [0.16, 1, 0.3, 1] } },
};
const springHover = { type: "spring", stiffness: 400, damping: 17 } as const;

interface MonthlyData {
  month: string;
  label: string;
  entradas: number;
  saidas: number;
  saldo: number;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [reminders, setReminders] = useState<{ id: string; title: string; due_at: string }[]>([]);
  const [todayVisitsToConfirm, setTodayVisitsToConfirm] = useState(0);
  const [urgentPayments, setUrgentPayments] = useState<(Contract & { clientName: string; clientPhone: string })[]>([]);
  const [paymentsModalOpen, setPaymentsModalOpen] = useState(false);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [upcoming, setUpcoming] = useState<(Contract & { clientName: string })[]>([]);
  const [pendingPayments, setPendingPayments] = useState<(Contract & { clientName: string })[]>([]);
  const [financialSummary, setFinancialSummary] = useState({ totalIn: 0, totalOut: 0, balance: 0 });
  const [confirmed, setConfirmed] = useState(0);
  const [awaiting, setAwaiting] = useState(0);
  const [futureCount, setFutureCount] = useState(0);
  const [ticketMedio, setTicketMedio] = useState(0);
  const [monthlyData, setMonthlyData] = useState<MonthlyData[]>([]);
  const [alerts, setAlerts] = useState<{ unsignedCount: number; urgentPayments: number }>({ unsignedCount: 0, urgentPayments: 0 });
  const [trends, setTrends] = useState<{ active: number; confirmed: number; awaiting: number; future: number } | null>(null);
  const [billingAlerts, setBillingAlerts] = useState<{ payLater: (Contract & { clientName: string })[]; partialDeposit: (Contract & { clientName: string })[] }>({ payLater: [], partialDeposit: [] });

  const [visitToContractRate, setVisitToContractRate] = useState<number | null>(null);
  const [visitToContractDetail, setVisitToContractDetail] = useState({ visits: 0, converted: 0 });
  const [whatsappToVisitRate, setWhatsappToVisitRate] = useState<number | null>(null);
  const [whatsappToVisitDetail, setWhatsappToVisitDetail] = useState({ whatsapp: 0, visits: 0 });

  const [waDate, setWaDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [waCount, setWaCount] = useState("");
  const [waSaving, setWaSaving] = useState(false);
  const [funcDateFrom, setFuncDateFrom] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [funcDateTo, setFuncDateTo] = useState(() => {
    const now = new Date();
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}-${String(last.getDate()).padStart(2, "0")}`;
  });
  const [empTotalDue, setEmpTotalDue] = useState(0);
  const [empTotalPaid, setEmpTotalPaid] = useState(0);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [allContracts, clients, totalIn, totalOut, balance, activePayments, manualEntries, expenses, visits] = await Promise.all([
          getContracts(), getClients(), getTotalEntries(), getTotalExpenses(), getBalance(),
          getActivePayments(), getManualEntries(), getExpenses(), getVisits(),
        ]);

        const active = allContracts.filter((c) => c.status !== "cancelled");
        const clientMap = Object.fromEntries(clients.map((c) => [c.id, c.name]));
        const conf = active.filter((c) => c.status === "confirmed").length;
        const awaitPay = active.filter(
          (c) => c.paymentStatus === "pending" || c.paymentStatus === "deposit_paid"
        ).length;
        const future = active.filter(
          (c) => parseLocalDate(c.eventDate) >= new Date()
        );

        const unsignedCount = active.filter(
          (c) => c.status === "awaiting_signature" || c.status === "awaiting_documents"
        ).length;
        const sevenDaysFromNow = addDays(new Date(), 7);
        const urgentPayments = active.filter(
          (c) => c.paymentStatus !== "paid_full" && parseLocalDate(c.eventDate) <= sevenDaysFromNow && parseLocalDate(c.eventDate) >= new Date()
        ).length;
        setAlerts({ unsignedCount, urgentPayments });

        // Billing alerts: "pagar depois" due today or overdue + partial deposits
        const today = new Date();
        const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

        const payLaterContracts = active.filter(c =>
          c.paymentChoice === "pagar_depois" &&
          c.paymentStatus !== "paid_full" &&
          c.paymentDueDate &&
          c.paymentDueDate <= todayStr
        ).map(c => ({ ...c, clientName: clientMap[c.clientId] || "—" }));

        const partialDepositContracts = active.filter(c => {
          if (c.paymentStatus === "paid_full" || c.paymentStatus === "pending") return false;
          const depositValue = (c.totalValue * c.depositPercent) / 100;
          const paid = c.totalValue - c.remainingValue;
          return paid > 0 && paid < depositValue;
        }).map(c => ({ ...c, clientName: clientMap[c.clientId] || "—" }));

        setBillingAlerts({ payLater: payLaterContracts, partialDeposit: partialDepositContracts });

        // Visitas de hoje que ainda precisam de confirmação (para os "nudges" da home)
        setTodayVisitsToConfirm(
          visits.filter((v: any) =>
            (v.visitDate || v.visit_date) === todayStr &&
            !["Confirmada", "Cancelada", "Convertida em contrato"].includes(v.status)
          ).length
        );

        // Pagamentos a vencer: eventos nos próximos 7 dias ainda não quitados
        const sevenAhead = addDays(new Date(), 7);
        const todayStart = new Date(new Date().setHours(0, 0, 0, 0));
        setUrgentPayments(
          active
            .filter((c) =>
              c.paymentStatus !== "paid_full" &&
              parseLocalDate(c.eventDate) >= todayStart &&
              parseLocalDate(c.eventDate) <= sevenAhead
            )
            .sort((a, b) => parseLocalDate(a.eventDate).getTime() - parseLocalDate(b.eventDate).getTime())
            .map((c) => {
              const cl = clients.find((x) => x.id === c.clientId);
              return { ...c, clientName: cl?.name || "—", clientPhone: (cl as any)?.phone || "" };
            })
        );

        setContracts(active);
        setConfirmed(conf);
        setAwaiting(awaitPay);
        setFutureCount(future.length);
        setFinancialSummary({ totalIn, totalOut, balance });

        // Monthly snapshot → month-over-month trends
        try {
          const { data: { user } } = await getAuthUser();
          if (user) {
            const n = new Date();
            const curMonth = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
            const prevMonth = n.getMonth() === 0
              ? `${n.getFullYear() - 1}-12`
              : `${n.getFullYear()}-${String(n.getMonth()).padStart(2, "0")}`;
            await (supabase.from("dashboard_snapshots" as any) as any).upsert({
              user_id: user.id, month: curMonth,
              active_contracts: active.length, confirmed: conf,
              awaiting_payment: awaitPay, future_events: future.length,
              updated_at: new Date().toISOString(),
            }, { onConflict: "user_id,month" });
            const { data: prev } = await (supabase.from("dashboard_snapshots" as any) as any)
              .select("*").eq("user_id", user.id).eq("month", prevMonth).maybeSingle();
            if (prev) setTrends({
              active: active.length - (prev.active_contracts || 0),
              confirmed: conf - (prev.confirmed || 0),
              awaiting: awaitPay - (prev.awaiting_payment || 0),
              future: future.length - (prev.future_events || 0),
            });
          }
        } catch {}
        setTicketMedio(active.length > 0 ? active.reduce((s, c) => s + c.totalValue, 0) / active.length : 0);

        setUpcoming(
          future
            .sort((a, b) => parseLocalDate(a.eventDate).getTime() - parseLocalDate(b.eventDate).getTime())
            .slice(0, 5)
            .map((c) => ({ ...c, clientName: clientMap[c.clientId] || "—" }))
        );

        setPendingPayments(
          active
            .filter((c) => c.paymentStatus !== "paid_full")
            .sort((a, b) => parseLocalDate(a.eventDate).getTime() - parseLocalDate(b.eventDate).getTime())
            .slice(0, 5)
            .map((c) => ({ ...c, clientName: clientMap[c.clientId] || "—" }))
        );

        // Conversão via visit_id (mais confiável)
        const allVisits = visits.filter((v) => v.status === "Confirmada" || v.status === "Convertida em contrato");
        const activeVisitIds = new Set(
          active.filter((c) => c.visitId).map((c) => c.visitId)
        );
        const convertedVisits = allVisits.filter((v) =>
          activeVisitIds.has(v.id) || v.status === "Convertida em contrato"
        ).length;

        if (allVisits.length > 0) {
          setVisitToContractRate(Math.round((convertedVisits / allVisits.length) * 100));
          setVisitToContractDetail({ visits: allVisits.length, converted: convertedVisits });
        }

        await loadWhatsAppConversion(waDate, visits);

        const now = new Date();
        const months: MonthlyData[] = [];
        for (let i = 5; i >= 0; i--) {
          const monthStart = startOfMonth(subMonths(now, i));
          const monthEnd = startOfMonth(subMonths(now, i - 1));
          const label = format(monthStart, "MMM yy", { locale: ptBR });

          const monthEntries = activePayments.filter((p) => {
            const d = parseISO(p.date);
            return !isBefore(d, monthStart) && isBefore(d, monthEnd);
          }).reduce((s, p) => s + p.amount, 0);

          const monthManual = manualEntries.filter((e) => {
            const d = parseISO(e.date);
            return !isBefore(d, monthStart) && isBefore(d, monthEnd);
          }).reduce((s, e) => s + e.amount, 0);

          const monthExp = expenses.filter((e) => {
            const d = parseISO(e.date);
            return !isBefore(d, monthStart) && isBefore(d, monthEnd);
          }).reduce((s, e) => s + e.amount, 0);

          const entradas = monthEntries + monthManual;
          months.push({
            month: format(monthStart, "yyyy-MM"),
            label,
            entradas,
            saidas: monthExp,
            saldo: entradas - monthExp,
          });
        }
        setMonthlyData(months);
      } catch {} finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Lembretes pendentes (para a seção de lembretes da home)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await (supabase.from("reminders" as any) as any)
        .select("id, title, due_at").eq("done", false).order("due_at", { ascending: true }).limit(4);
      if (!cancelled) setReminders((data as any[]) || []);
    })();
    return () => { cancelled = true; };
  }, []);

  const [, forceUpdate] = useState(0);
  useEffect(() => {
    const onFocus = () => forceUpdate(n => n + 1);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") onFocus();
    });
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const loadWhatsAppConversion = async (date: string, visitsData?: any[]) => {
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) return;

      const { data } = await (supabase.from("daily_whatsapp_contacts" as any) as any)
        .select("contact_count")
        .eq("user_id", user.id)
        .eq("contact_date", date)
        .maybeSingle();

      const contactCount = data?.contact_count || 0;

      let dayVisits: any[];
      if (visitsData) {
        dayVisits = visitsData;
      } else {
        dayVisits = await getVisits();
      }
      const visitsOnDate = dayVisits.filter((v) => {
        const created = new Date(v.createdAt);
        const createdStr = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, "0")}-${String(created.getDate()).padStart(2, "0")}`;
        return createdStr === date;
      }).length;

      if (contactCount > 0) {
        setWhatsappToVisitRate(Math.round((visitsOnDate / contactCount) * 100));
      } else {
        setWhatsappToVisitRate(null);
      }
      setWhatsappToVisitDetail({ whatsapp: contactCount, visits: visitsOnDate });

      if (contactCount > 0) {
        setWaCount(String(contactCount));
      } else {
        setWaCount("");
      }
    } catch {}
  };

  const handleSaveWhatsAppCount = async () => {
    if (!waDate || !waCount) { toast.error("Preencha a data e a quantidade"); return; }
    setWaSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) throw new Error("Não autenticado");

      const { data: existing } = await (supabase.from("daily_whatsapp_contacts" as any) as any)
        .select("id")
        .eq("user_id", user.id)
        .eq("contact_date", waDate)
        .maybeSingle();

      if (existing) {
        await (supabase.from("daily_whatsapp_contacts" as any) as any)
          .update({ contact_count: parseInt(waCount) })
          .eq("id", existing.id);
      } else {
        await (supabase.from("daily_whatsapp_contacts" as any) as any)
          .insert({ user_id: user.id, contact_date: waDate, contact_count: parseInt(waCount) });
      }

      toast.success("Contatos WhatsApp salvos!");
      await loadWhatsAppConversion(waDate);
    } catch {
      toast.error("Erro ao salvar");
    } finally {
      setWaSaving(false);
    }
  };

  const handleWaDateChange = async (newDate: string) => {
    setWaDate(newDate);
    await loadWhatsAppConversion(newDate);
  };

  const tooltipFormatter = (value: number) => fmt(value);

  const funcStart = new Date(funcDateFrom + "T00:00:00");
  const funcEnd = new Date(funcDateTo + "T23:59:59");
  const contratosFechadosDash = contracts.filter(c => {
    const d = new Date(c.createdAt);
    return d >= funcStart && d <= funcEnd;
  });

  useEffect(() => {
    const loadEmpData = async () => {
      const { data: { user } } = await getAuthUser();
      if (!user) return;

      const { data: empData } = await (supabase.from("employees" as any) as any)
        .select("*").eq("user_id", user.id).eq("is_active", true);
      const { data: payData } = await (supabase.from("employee_payments" as any) as any)
        .select("*").eq("user_id", user.id);

      const employees = empData || [];
      const empPayments = payData || [];

      let totalDue = 0;
      let totalPaid = 0;
      for (const emp of employees) {
        if (emp.payment_type === "por_contrato") {
          totalDue += contratosFechadosDash.length * Number(emp.payment_value);
        } else if (emp.payment_type === "fixo_mensal") {
          totalDue += Number(emp.payment_value);
        }
        totalPaid += empPayments
          .filter((p: any) => p.employee_id === emp.id && new Date(p.date) >= funcStart && new Date(p.date) <= funcEnd)
          .reduce((s: number, p: any) => s + Number(p.amount), 0);
      }
      setEmpTotalDue(totalDue);
      setEmpTotalPaid(totalPaid);
    };
    loadEmpData();
  }, [funcDateFrom, funcDateTo, contracts]);

  const funcFaltaDash = Math.max(0, empTotalDue - empTotalPaid);

  if (loading) {
    return (
      <div className="space-y-8">
        <div className="space-y-2">
          <Skeleton className="h-8 w-44 rounded-xl" style={{ background: "var(--fc-border)" }} />
          <Skeleton className="h-4 w-60 rounded-lg" style={{ background: "var(--fc-border)" }} />
        </div>
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="rounded-[22px] border p-5 flex items-center gap-4"
                 style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
              <Skeleton className="w-12 h-12 rounded-full flex-shrink-0" style={{ background: "var(--fc-border)" }} />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-20 rounded" style={{ background: "var(--fc-border)" }} />
                <Skeleton className="h-7 w-14 rounded" style={{ background: "var(--fc-border)" }} />
              </div>
            </div>
          ))}
        </div>
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="rounded-[22px] border p-5"
                 style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
              <Skeleton className="w-10 h-10 rounded-full mb-3" style={{ background: "var(--fc-border)" }} />
              <Skeleton className="h-3 w-16 rounded mb-2" style={{ background: "var(--fc-border)" }} />
              <Skeleton className="h-6 w-24 rounded" style={{ background: "var(--fc-border)" }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const netBalance = financialSummary.balance - empTotalPaid;
  const contractValues = contracts.map((c) => c.totalValue).filter((v) => v > 0);
  const maxTicket = contractValues.length ? Math.max(...contractValues) : 0;
  const minTicket = contractValues.length ? Math.min(...contractValues) : 0;

  const STAT_CARDS = [
    { label: "Contratos ativos", value: contracts.length, delta: trends?.active, icon: FileText, bg: "var(--fc-primary-lt)", color: "var(--fc-primary)", onClick: () => navigate("/admin/contracts") },
    { label: "Confirmados", value: confirmed, delta: trends?.confirmed, icon: CheckCircle, bg: "#f0fdf4", color: "#16a34a", onClick: () => navigate("/admin/contracts") },
    { label: "Aguardando pgto", value: awaiting, delta: trends?.awaiting, icon: Clock, bg: "#fffaeb", color: "#d97706", onClick: () => navigate("/admin/financial") },
    { label: "Eventos futuros", value: futureCount, delta: trends?.future, icon: CalendarDays, bg: "#eff6ff", color: "#2563eb", onClick: () => navigate("/admin/agenda") },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      {/* Header — hero banner */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-[26px] p-6 sm:p-7"
        style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 55%, #35896a 100%)", boxShadow: "0 14px 38px rgba(20,60,44,0.28)" }}
      >
        <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} />
        <div className="absolute -right-16 top-16 w-44 h-44 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] mb-1.5" style={{ color: "rgba(255,255,255,0.72)" }}>
              {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="text-[26px] sm:text-[30px] font-black tracking-tight leading-none" style={{ color: "#fff", letterSpacing: "-0.03em" }}>
              {(() => { const h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; })()} <span className="inline-block" style={{ transformOrigin: "70% 80%", animation: "wave 2.4s ease-in-out infinite" }}>👋</span>
            </h1>
            <p className="text-[13px] mt-2 font-medium" style={{ color: "rgba(255,255,255,0.82)" }}>Espaço Lamoniê · visão geral do seu negócio</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => navigate("/admin/contracts")} className="gap-1.5 h-9 rounded-xl text-xs font-bold border-0" style={{ background: "#fff", color: "#1F4D3A" }}>
              <Plus size={14} /> <span className="hidden xs:inline">Novo </span>Contrato
            </Button>
            <Button size="sm" onClick={() => navigate("/admin/financial")} className="gap-1.5 h-9 rounded-xl text-xs hidden sm:inline-flex border-0" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", backdropFilter: "blur(6px)" }}>
              <DollarSign size={14} /> Pagamento
            </Button>
            <Button size="sm" onClick={() => navigate("/admin/agenda")} className="gap-1.5 h-9 rounded-xl text-xs hidden sm:inline-flex border-0" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", backdropFilter: "blur(6px)" }}>
              <CalendarDays size={14} /> Agenda
            </Button>
          </div>
        </div>
        {/* Chips de KPI (HUD) */}
        <div className="relative mt-5 flex flex-wrap gap-2">
          {[
            { icon: CalendarDays, label: `${futureCount} evento${futureCount !== 1 ? "s" : ""}`, onClick: () => navigate("/admin/agenda") },
            { icon: FileText, label: `${contracts.length} contrato${contracts.length !== 1 ? "s" : ""}`, onClick: () => navigate("/admin/contracts") },
            { icon: Clock, label: `${awaiting} aguardando`, onClick: () => navigate("/admin/financial") },
            { icon: Bell, label: `${reminders.length} lembrete${reminders.length !== 1 ? "s" : ""}`, onClick: () => navigate("/admin/hoje") },
          ].map((chip, i) => (
            <button key={i} onClick={chip.onClick} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold transition-transform active:scale-95" style={{ background: "rgba(255,255,255,0.16)", color: "#fff", backdropFilter: "blur(6px)" }}>
              <chip.icon size={13} /> {chip.label}
            </button>
          ))}
        </div>
      </motion.div>

      {/* ── Lembretes & Hoje (nudges) ── */}
      <NudgesSection
        reminders={reminders}
        todayVisitsToConfirm={todayVisitsToConfirm}
        urgentCount={urgentPayments.length}
        unsignedCount={alerts.unsignedCount}
        navigate={navigate}
        onOpenPayments={() => setPaymentsModalOpen(true)}
      />

      {/* Modal (bottom sheet) — pagamentos a vencer, com cobrança em 1 clique */}
      <Dialog open={paymentsModalOpen} onOpenChange={setPaymentsModalOpen}>
        <DialogContent className="p-0 sm:p-0 gap-0 max-w-md" hideClose>
          <DialogHeader className="px-5 pt-6 pb-4 text-left" style={{ borderBottom: "1px solid var(--fc-border)" }}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl shrink-0" style={{ background: "#fff7ed", color: "#b45309" }}><DollarSign size={18} /></span>
              <div>
                <DialogTitle className="text-[15px] font-bold" style={{ color: "var(--fc-text-900)" }}>Pagamentos a vencer</DialogTitle>
                <p className="text-[12px]" style={{ color: "var(--fc-text-500)" }}>Eventos nos próximos 7 dias · toque para cobrar</p>
              </div>
            </div>
          </DialogHeader>
          <div className="max-h-[62dvh] overflow-y-auto divide-y" style={{ borderColor: "var(--fc-border)" }}>
            {urgentPayments.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm" style={{ color: "var(--fc-text-400)" }}>Nenhum pagamento a vencer nos próximos 7 dias 🎉</p>
            ) : urgentPayments.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{c.clientName}</p>
                  <p className="text-[11px]" style={{ color: "var(--fc-text-500)" }}>{c.eventType} · {formatDateBR(c.eventDate)}</p>
                  <p className="text-[12px] font-bold mt-0.5" style={{ color: "var(--fc-pink-dk)" }}>falta {fmt(c.remainingValue)}</p>
                </div>
                <button
                  type="button"
                  disabled={!c.clientPhone}
                  onClick={() => window.open(waLink(c.clientPhone, `Olá ${c.clientName}! Faltam poucos dias para o seu evento no Espaço Lamoniê (${formatDateBR(c.eventDate)}). Consta um valor em aberto de ${fmt(c.remainingValue)}. Podemos combinar o pagamento?`), "_blank", "noopener,noreferrer")}
                  className="inline-flex items-center gap-1.5 text-[12px] font-bold px-3 h-9 rounded-full transition-transform active:scale-95 whitespace-nowrap disabled:opacity-40"
                  style={{ background: "#25D366", color: "#fff" }}
                >
                  <MessageCircle size={14} /> Cobrar
                </button>
              </div>
            ))}
          </div>
          <div className="px-4 pt-4" style={{ borderTop: "1px solid var(--fc-border)", paddingBottom: "calc(16px + var(--safe-bottom))" }}>
            <Button variant="outline" className="w-full rounded-xl" onClick={() => setPaymentsModalOpen(false)}>Fechar</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Ações rápidas ── */}
      <div>
        <p className="text-[13px] font-bold mb-2.5" style={{ color: "var(--fc-text-700)" }}>Ações rápidas</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Novo contrato", icon: Plus, bg: "var(--fc-primary-lt)", color: "var(--fc-primary)", onClick: () => navigate("/admin/contracts") },
            { label: "Nova visita", icon: CalendarDays, bg: "#eff6ff", color: "#2563eb", onClick: () => navigate("/admin/visits") },
            { label: "Registrar pagamento", icon: DollarSign, bg: "#f0fdf4", color: "#16a34a", onClick: () => navigate("/admin/financial") },
            { label: "Novo lembrete", icon: Bell, bg: "#fffaeb", color: "#d97706", onClick: () => navigate("/admin/hoje") },
          ].map((a) => (
            <button key={a.label} onClick={a.onClick} className="flex flex-col items-center justify-center gap-2 rounded-[22px] border p-4 text-center transition-transform active:scale-[0.97]" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: a.bg, color: a.color }}><a.icon size={20} /></span>
              <span className="text-[12px] font-bold leading-tight" style={{ color: "var(--fc-text-700)" }}>{a.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── STAT CARDS — estilo claro (FitLevUp) ── */}
      <motion.div variants={cardContainer} initial="hidden" animate="show" className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {STAT_CARDS.map((card) => (
          <motion.button
            key={card.label}
            variants={cardItem}
            whileHover={{ y: -4, transition: springHover }}
            whileTap={{ scale: 0.97 }}
            onClick={card.onClick}
            className="relative rounded-[22px] border p-5 text-left w-full overflow-hidden"
            style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
          >
            <div className="flex items-center justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: card.bg, color: card.color }}>
                <card.icon size={20} />
              </span>
              {typeof card.delta === "number" && card.delta !== 0 && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                  style={{ background: card.delta > 0 ? "var(--fc-green-bg)" : "var(--fc-pink-bg)", color: card.delta > 0 ? "var(--fc-green-dk)" : "var(--fc-pink-dk)" }}>
                  {card.delta > 0 ? "▲" : "▼"} {Math.abs(card.delta)}
                </span>
              )}
            </div>
            <p className="text-[32px] font-black mt-3 leading-none tabular-nums" style={{ color: "var(--fc-text-900)", letterSpacing: "-1.5px" }}>{card.value}</p>
            <p className="text-[11px] mt-1.5 font-semibold" style={{ color: "var(--fc-text-500)" }}>{card.label}</p>
          </motion.button>
        ))}
      </motion.div>

      {/* ── SAÚDE FINANCEIRA ── */}
      <motion.div variants={cardContainer} initial="hidden" animate="show" className="max-w-2xl">
        {/* Lucro líquido hero */}
        <motion.div
          variants={cardItem}
          whileHover={{ y: -3, transition: springHover }}
          className="rounded-[22px] border p-6 flex flex-col justify-between"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
        >
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "var(--fc-primary-lt)" }}>
              <Wallet size={15} style={{ color: "var(--fc-primary)" }} />
            </div>
            <span className="text-xs font-semibold" style={{ color: "var(--fc-text-500)" }}>Lucro Líquido</span>
          </div>
          <p className="text-[36px] font-black leading-none" style={{ color: netBalance >= 0 ? "var(--fc-green-dk)" : "var(--fc-pink-dk)", letterSpacing: "-1.5px" }}>
            {fmt(netBalance)}
          </p>
          <div className="flex items-center gap-4 mt-4">
            <div>
              <p className="text-[10px] text-muted-foreground">Receita</p>
              <p className="text-sm font-bold" style={{ color: "var(--fc-green-dk)" }}>{fmt(financialSummary.totalIn)}</p>
            </div>
            <div className="w-px h-6" style={{ background: "var(--fc-border)" }} />
            <div>
              <p className="text-[10px] text-muted-foreground">Despesas</p>
              <p className="text-sm font-bold" style={{ color: "var(--fc-pink-dk)" }}>{fmt(financialSummary.totalOut)}</p>
            </div>
            <div className="w-px h-6" style={{ background: "var(--fc-border)" }} />
            <div>
              <p className="text-[10px] text-muted-foreground">Func.</p>
              <p className="text-sm font-bold" style={{ color: "var(--fc-purple-dk)" }}>{fmt(empTotalPaid)}</p>
            </div>
          </div>
          {financialSummary.totalIn > 0 && (
            <div className="mt-4">
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--fc-border)" }}>
                <div className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(100, ((financialSummary.totalOut + empTotalPaid) / financialSummary.totalIn) * 100)}%`, background: "linear-gradient(90deg, var(--fc-pink-dk), #f97316)" }} />
              </div>
              <p className="text-[10px] mt-1" style={{ color: "var(--fc-text-300)" }}>
                {Math.round(((financialSummary.totalOut + empTotalPaid) / financialSummary.totalIn) * 100)}% da receita em custos
              </p>
            </div>
          )}
        </motion.div>
      </motion.div>

      {/* ── CHARTS ── */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[22px] border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <h2 className="text-[14px] font-bold mb-0.5" style={{ color: "var(--fc-text-900)" }}>Receita vs Despesas</h2>
          <p className="text-[11px] mb-5" style={{ color: "var(--fc-text-500)" }}>Últimos 6 meses</p>
          <div className="h-[260px]">
            {monthlyData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyData} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                  <Tooltip formatter={tooltipFormatter} contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "12px", fontSize: "11px", boxShadow: "0 4px 12px rgb(0 0 0 / 0.08)" }} labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }} />
                  <Legend wrapperStyle={{ fontSize: "10px", paddingTop: "8px" }} />
                  <Bar dataKey="entradas" name="Entradas" fill="hsl(var(--success))" radius={[6, 6, 0, 0]} barSize={20} isAnimationActive={false} />
                  <Bar dataKey="saidas" name="Saídas" fill="hsl(var(--danger))" radius={[6, 6, 0, 0]} barSize={20} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Sem dados</div>}
          </div>
        </div>

        <div className="rounded-[22px] border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <h2 className="text-[14px] font-bold mb-0.5" style={{ color: "var(--fc-text-900)" }}>Evolução do Saldo</h2>
          <p className="text-[11px] mb-5" style={{ color: "var(--fc-text-500)" }}>Saldo acumulado por mês</p>
          <div className="h-[260px]">
            {monthlyData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyData} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="saldoGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.15} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                  <Tooltip formatter={tooltipFormatter} contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "12px", fontSize: "11px", boxShadow: "0 4px 12px rgb(0 0 0 / 0.08)" }} labelStyle={{ color: "hsl(var(--foreground))", fontWeight: 600 }} />
                  <Area type="monotone" dataKey="saldo" name="Saldo" stroke="hsl(var(--primary))" fill="url(#saldoGradient)" strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Sem dados</div>}
          </div>
        </div>
      </div>

      {/* ── LISTAS ── */}
      <motion.div variants={cardContainer} initial="hidden" animate="show" className="grid gap-5 lg:grid-cols-2">
        <motion.div variants={cardItem} className="rounded-[22px] border overflow-hidden" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="text-[14px] font-bold" style={{ color: "var(--fc-text-900)" }}>Próximos eventos</h2>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--fc-text-500)" }}>Agenda dos próximos dias</p>
            </div>
            <button onClick={() => navigate("/admin/agenda")} className="text-[11px] font-semibold flex items-center gap-1 rounded-lg px-3 py-1.5 transition-colors" style={{ color: "var(--fc-primary)", background: "var(--fc-primary-lt)" }}>
              Ver agenda <ArrowRight size={10} />
            </button>
          </div>
          <div style={{ borderTop: "1px solid var(--fc-border)" }}>
            {upcoming.length === 0
              ? <p className="px-5 py-10 text-center text-xs" style={{ color: "var(--fc-text-300)" }}>Nenhum evento agendado</p>
              : upcoming.map((ev) => (
                <motion.div key={ev.id} whileHover={{ backgroundColor: "var(--fc-bg)" }} transition={{ duration: 0.15 }} className="flex items-center gap-3 px-5 py-3.5 cursor-pointer" style={{ borderBottom: "1px solid var(--fc-border)" }} onClick={() => navigate("/admin/agenda")}>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: "var(--fc-primary-lt)" }}>
                    <CalendarDays size={14} style={{ color: "var(--fc-primary)" }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{ev.clientName}</p>
                    <p className="text-[11px]" style={{ color: "var(--fc-text-500)" }}>{ev.eventType}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold tabular-nums" style={{ color: "var(--fc-text-700)" }}>{formatDateBR(ev.eventDate)}</p>
                    <p className="text-[11px]" style={{ color: "var(--fc-text-300)" }}>{ev.eventTime}</p>
                  </div>
                </motion.div>
              ))
            }
          </div>
        </motion.div>

        <motion.div variants={cardItem} className="rounded-[22px] border overflow-hidden" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="text-[14px] font-bold" style={{ color: "var(--fc-text-900)" }}>Pagamentos pendentes</h2>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--fc-text-500)" }}>Aguardando confirmação</p>
            </div>
            <button onClick={() => navigate("/admin/financial")} className="text-[11px] font-semibold flex items-center gap-1 rounded-lg px-3 py-1.5 transition-colors" style={{ color: "var(--fc-primary)", background: "var(--fc-primary-lt)" }}>
              Financeiro <ArrowRight size={10} />
            </button>
          </div>
          <div style={{ borderTop: "1px solid var(--fc-border)" }}>
            {pendingPayments.length === 0
              ? <p className="px-5 py-10 text-center text-xs" style={{ color: "var(--fc-text-300)" }}>Pagamentos em dia 🎉</p>
              : pendingPayments.map((c) => (
                <motion.div key={c.id} whileHover={{ backgroundColor: "var(--fc-bg)" }} transition={{ duration: 0.15 }} className="flex items-center gap-3 px-5 py-3.5 cursor-pointer" style={{ borderBottom: "1px solid var(--fc-border)" }} onClick={() => navigate("/admin/financial")}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{c.clientName}</p>
                    <p className="text-[11px]" style={{ color: "var(--fc-text-500)" }}>{c.eventType}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold tabular-nums" style={{ color: "var(--fc-pink-dk)" }}>{fmt(c.remainingValue)}</p>
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold border ${PAYMENT_STATUS_COLORS[c.paymentStatus]}`}>
                      {PAYMENT_STATUS_LABELS[c.paymentStatus]}
                    </span>
                  </div>
                </motion.div>
              ))
            }
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}

/* ── Seção "Para hoje" — o que precisa ser feito, em destaque ── */
function NudgesSection({
  reminders, todayVisitsToConfirm, urgentCount, unsignedCount, navigate, onOpenPayments,
}: {
  reminders: { id: string; title: string; due_at: string }[];
  todayVisitsToConfirm: number;
  urgentCount: number;
  unsignedCount: number;
  navigate: (to: string) => void;
  onOpenPayments: () => void;
}) {
  const dueLabel = (iso: string) => {
    const d = new Date(iso); const now = new Date();
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (d < now) return `atrasado · ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${time}`;
    if (d.toDateString() === now.toDateString()) return `hoje ${time}`;
    if (d.toDateString() === tomorrow.toDateString()) return `amanhã ${time}`;
    return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${time}`;
  };

  type Nudge = { key: string; icon: any; color: string; bg: string; text: string; sub?: string; to?: string; onClick?: () => void };
  const nudges: Nudge[] = [];
  reminders.forEach((r) => nudges.push({ key: `r-${r.id}`, icon: Bell, color: "#d97706", bg: "#fffaeb", text: r.title, sub: dueLabel(r.due_at), to: "/admin/hoje" }));
  if (todayVisitsToConfirm > 0) nudges.push({ key: "visits", icon: CheckCircle, color: "#2563eb", bg: "#eff6ff", text: `Confirmar ${todayVisitsToConfirm} visita${todayVisitsToConfirm !== 1 ? "s" : ""} de hoje`, sub: "toque para resolver", to: "/admin/hoje" });
  if (unsignedCount > 0) nudges.push({ key: "sign", icon: FileText, color: "var(--fc-primary)", bg: "var(--fc-primary-lt)", text: `${unsignedCount} contrato${unsignedCount !== 1 ? "s" : ""} aguardando assinatura`, sub: "gerar / acompanhar", to: "/admin/contracts" });
  if (urgentCount > 0) nudges.push({ key: "pay", icon: DollarSign, color: "#b45309", bg: "#fff7ed", text: `${urgentCount} pagamento${urgentCount !== 1 ? "s" : ""} a vencer`, sub: "evento em ≤7 dias · cobrar no WhatsApp", onClick: onOpenPayments });

  return (
    <div className="rounded-[22px] border overflow-hidden" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
      <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--fc-border)" }}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}><Sun size={16} /></span>
        <h2 className="text-[14px] font-bold flex-1" style={{ color: "var(--fc-text-900)" }}>Para hoje</h2>
        <button onClick={() => navigate("/admin/hoje")} className="text-[11px] font-semibold flex items-center gap-1 rounded-lg px-3 py-1.5" style={{ color: "var(--fc-primary)", background: "var(--fc-primary-lt)" }}>
          Abrir <ArrowRight size={10} />
        </button>
      </div>
      {nudges.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm" style={{ color: "var(--fc-text-400)" }}>Tudo em dia por aqui 🎉</p>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--fc-border)" }}>
          {nudges.slice(0, 6).map((n) => (
            <button key={n.key} onClick={() => (n.onClick ? n.onClick() : navigate(n.to!))} className="flex items-center gap-3 px-4 sm:px-5 py-3.5 w-full text-left transition-colors hover:bg-[var(--fc-bg)]">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: n.bg, color: n.color }}><n.icon size={16} /></span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{n.text}</p>
                {n.sub && <p className="text-[11px] font-semibold truncate" style={{ color: n.sub.startsWith("atrasado") ? "var(--fc-pink)" : "var(--fc-text-500)" }}>{n.sub}</p>}
              </div>
              <ChevronRight size={16} style={{ color: "var(--fc-text-300)" }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
