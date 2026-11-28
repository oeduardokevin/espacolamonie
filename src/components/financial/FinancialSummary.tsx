import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CurrencyInput } from "@/components/CurrencyInput";
import { toast } from "sonner";
import { todayLocalStr } from "@/lib/dateUtils";
import {
  TrendingUp, TrendingDown, DollarSign, Calendar, AlertTriangle,
  CheckCircle2, BarChart3, Target, Wallet, Sparkles, Info,
  Zap, ChevronRight, History,
} from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from "recharts";
import type { FinancialData } from "./types";
import { getAuthUser } from "@/lib/authUser";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Allocation percentages (secretary guidance)
const ALLOC = { funcionarios: 30, marketing: 10, manutencao: 10, reserva: 10, livre: 40 };

interface Props {
  data: FinancialData;
  onTabChange: (tab: string) => void;
  onReload: () => void;
}

export default function FinancialSummary({ data, onTabChange, onReload }: Props) {
  const {
    recebidoNoMes, despesasDoMes, lucroDoMes, empTotalDue, empTotalPaid,
    activeContracts, expenses, manualEntries, payments,
    monthStart, monthEnd, allEntradas, allSaidas, extrato, periodLabel,
    periodStartISO, periodEndISO, isAllPeriod,
    monthContracts, nextMonthContracts, aReceberMesAtual, aReceberProximoMes,
    cashAdjustments, contractClientMap,
  } = data;

  const [balanceOpen, setBalanceOpen] = useState(false);
  const [newBalance, setNewBalance] = useState(0);
  const [balanceNotes, setBalanceNotes] = useState("");
  const [balanceSaving, setBalanceSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // ── Account Balance ──────────────────────────────────────────────────────
  const accountBalance = useMemo(() => {
    const today = todayLocalStr();
    const last = cashAdjustments?.[0];
    if (!last) {
      const entradas = payments.reduce((s, p) => s + p.amount, 0)
        + manualEntries.reduce((s, e) => s + e.amount, 0);
      const saidas = expenses.filter(e => e.date <= today).reduce((s, e) => s + e.amount, 0);
      return { value: entradas - saidas, hasAdjustment: false, lastDate: null as string | null, lastNotes: "" };
    }
    const cutoff = last.adjustment_date;
    const entradas = payments.filter(p => p.date > cutoff).reduce((s, p) => s + p.amount, 0)
      + manualEntries.filter(m => m.date > cutoff).reduce((s, m) => s + m.amount, 0);
    const saidas = expenses.filter(e => e.date > cutoff && e.date <= today).reduce((s, e) => s + e.amount, 0);
    return {
      value: Number(last.balance) + entradas - saidas,
      hasAdjustment: true, lastDate: last.adjustment_date, lastNotes: last.notes,
    };
  }, [cashAdjustments, payments, manualEntries, expenses]);

  // ── Smart Alerts ─────────────────────────────────────────────────────────
  const alerts = useMemo(() => {
    const today = todayLocalStr();
    const arr: { tipo: "ok" | "warn" | "danger" | "info"; msg: string }[] = [];

    const addDays = (n: number) => {
      const d = new Date(); d.setDate(d.getDate() + n);
      return d.toISOString().slice(0, 10);
    };

    const compromissos90d = expenses
      .filter(e => e.date > today && e.date <= addDays(90))
      .reduce((s, e) => s + e.amount, 0);

    const parcelasProximas = expenses.filter(e => e.date > today && e.date <= addDays(7));

    const receitaProjetada = recebidoNoMes + aReceberMesAtual;
    const lucroProjetado = receitaProjetada - despesasDoMes - empTotalPaid;
    const margem = receitaProjetada > 0 ? (lucroProjetado / receitaProjetada) * 100 : 0;

    if (lucroProjetado < 0) {
      arr.push({ tipo: "danger", msg: `Projeção de prejuízo de ${fmt(Math.abs(lucroProjetado))}. Reduza despesas ou acelere recebimentos.` });
    }
    if (margem < 15 && margem > -1 && receitaProjetada > 0) {
      arr.push({ tipo: "warn", msg: `Margem baixa (${margem.toFixed(1)}%). O ideal é acima de 25%.` });
    }
    if (accountBalance.value < compromissos90d * 0.3 && compromissos90d > 100) {
      arr.push({ tipo: "warn", msg: `Caixa cobre menos de 30% dos compromissos dos próximos 90 dias (${fmt(compromissos90d)}).` });
    }
    if (despesasDoMes > recebidoNoMes && recebidoNoMes > 0) {
      arr.push({ tipo: "warn", msg: "Despesas do período superaram o recebido. Atenção ao caixa." });
    }
    if (parcelasProximas.length > 0) {
      const total = parcelasProximas.reduce((s, e) => s + e.amount, 0);
      arr.push({ tipo: "info", msg: `${parcelasProximas.length} despesa(s) vencendo nos próximos 7 dias — total ${fmt(total)}.` });
    }
    if (accountBalance.value > 0 && lucroProjetado > 0) {
      const capacidade = Math.max(0, accountBalance.value - compromissos90d * 0.3);
      if (capacidade > 200) {
        arr.push({ tipo: "ok", msg: `Você pode investir ou reservar até ${fmt(capacidade)} com segurança agora.` });
      }
    }
    if (margem >= 30 && receitaProjetada > 0) {
      arr.push({ tipo: "ok", msg: `Excelente margem de ${margem.toFixed(1)}% — negócio muito saudável.` });
    }
    if (arr.length === 0) {
      arr.push({ tipo: "ok", msg: "Tudo em ordem! Saúde financeira saudável neste período." });
    }
    return arr;
  }, [recebidoNoMes, despesasDoMes, empTotalPaid, aReceberMesAtual, accountBalance, expenses]);

  // ── Secretary: payments in selected period ───────────────────────────────
  const recentPayments = useMemo(() => {
    return allEntradas.filter(e => e.amount >= 100).slice(0, 3);
  }, [allEntradas]);

  // ── Charts ───────────────────────────────────────────────────────────────
  const evolutionData = useMemo(() => {
    const grouped = new Map<string, { receita: number; despesa: number }>();
    for (const item of extrato) {
      const key = item.date.slice(0, 7);
      const current = grouped.get(key) || { receita: 0, despesa: 0 };
      if (item.type === "entrada") current.receita += item.amount;
      else current.despesa += item.amount;
      grouped.set(key, current);
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, values]) => {
      const [y, m] = key.split("-").map(Number);
      const label = new Date(y, m - 1).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", "");
      return { label, ...values, lucro: values.receita - values.despesa };
    });
  }, [extrato]);

  const filteredCashAdjustments = useMemo(
    () => cashAdjustments.filter((item) => isAllPeriod || (item.adjustment_date >= periodStartISO && item.adjustment_date <= periodEndISO)),
    [cashAdjustments, isAllPeriod, periodStartISO, periodEndISO]
  );

  // ── Derived values ───────────────────────────────────────────────────────
  const funcFalta = Math.max(0, empTotalDue - empTotalPaid);
  const receitaProjetada = recebidoNoMes + aReceberMesAtual;
  const lucroProjetado = receitaProjetada - despesasDoMes - empTotalPaid;

  const contractsPaidThisMonth = activeContracts.filter(c => {
    const date = c.createdAt.slice(0, 10);
    return (isAllPeriod || (date >= periodStartISO && date <= periodEndISO))
      && (c.paymentStatus === "deposit_paid" || c.paymentStatus === "paid_full");
  });
  const ticketMedio = contractsPaidThisMonth.length > 0
    ? contractsPaidThisMonth.reduce((s, c) => s + c.totalValue, 0) / contractsPaidThisMonth.length
    : 0;

  // ── Alert styles ─────────────────────────────────────────────────────────
  const alertStyle = (tipo: string) => {
    if (tipo === "danger") return { bg: "#fff5f6", border: "#fecdd3", color: "#be123c", accent: "#e11d48", badge: "#ffe4e6", title: "Atenção crítica" };
    if (tipo === "warn")   return { bg: "#fffdf5", border: "#fde68a", color: "#92400e", accent: "#f59e0b", badge: "#fef3c7", title: "Atenção" };
    if (tipo === "ok")     return { bg: "#f6fefa", border: "#bbf7d0", color: "#166534", accent: "#16a34a", badge: "#dcfce7", title: "Tudo certo" };
    return { bg: "#f5f9ff", border: "#bfdbfe", color: "#1d4ed8", accent: "#3b82f6", badge: "#dbeafe", title: "Informação" };
  };
  const alertIcon = (tipo: string) => {
    if (tipo === "danger" || tipo === "warn") return <AlertTriangle size={15} />;
    if (tipo === "ok") return <CheckCircle2 size={15} />;
    return <Info size={15} />;
  };

  // ── Save balance ─────────────────────────────────────────────────────────
  const handleSaveBalance = async () => {
    setBalanceSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) throw new Error("Não autenticado");
      await (supabase.from("cash_balance_adjustments" as any) as any).insert({
        user_id: user.id,
        balance: newBalance,
        adjustment_date: todayLocalStr(),
        notes: balanceNotes,
      });
      toast.success("Saldo atualizado!");
      setBalanceOpen(false);
      setBalanceNotes("");
      onReload();
    } catch { toast.error("Erro ao salvar saldo"); }
    finally { setBalanceSaving(false); }
  };

  return (
    <div className="space-y-5">

      {/* ── SALDO DA CONTA ─────────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden"
        style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 100%)", boxShadow: "0 4px 24px rgba(31,77,58,0.25)" }}>
        <div className="p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <Wallet size={15} style={{ color: "rgba(255,255,255,0.65)" }} />
              <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.65)" }}>
                Saldo em Conta
              </span>
            </div>
            <p className="text-3xl sm:text-4xl font-black tabular-nums leading-none" style={{ color: "white", letterSpacing: "-1.5px" }}>
              {fmt(accountBalance.value)}
            </p>
            <p className="text-[11px] mt-2" style={{ color: "rgba(255,255,255,0.55)" }}>
              {accountBalance.hasAdjustment && accountBalance.lastDate
                ? `Atualizado em ${new Date(accountBalance.lastDate + "T12:00:00").toLocaleDateString("pt-BR")} · entradas/despesas posteriores já incluídas`
                : "Calculado automaticamente com base em entradas e saídas"}
            </p>
          </div>
          <div className="flex gap-2 shrink-0 w-full sm:w-auto">
            <Button size="sm" variant="ghost" onClick={() => setHistoryOpen(true)}
              className="flex-1 sm:flex-none gap-1.5 text-xs rounded-xl"
              style={{ background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.8)", border: "1px solid rgba(255,255,255,0.2)" }}>
              <History size={13} /> Histórico
            </Button>
            <Button size="sm" onClick={() => { setNewBalance(Math.round(accountBalance.value)); setBalanceOpen(true); }}
              className="flex-1 sm:flex-none gap-1.5 text-xs rounded-xl"
              style={{ background: "rgba(255,255,255,0.2)", color: "white", border: "1px solid rgba(255,255,255,0.3)" }}>
              Ajustar Saldo
            </Button>
          </div>
        </div>
        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4" style={{ borderTop: "1px solid rgba(255,255,255,0.12)" }}>
          {[
            { label: "Recebido", value: fmt(recebidoNoMes), color: "#86efac" },
            { label: "Despesas", value: fmt(despesasDoMes), color: "#fca5a5" },
            { label: "Lucro Período", value: fmt(lucroDoMes), color: lucroDoMes >= 0 ? "#86efac" : "#fca5a5" },
            { label: "A Receber", value: fmt(aReceberMesAtual), color: "#fde68a" },
          ].map((s, i) => (
            <div key={s.label} className="px-3 py-2.5 text-center"
              style={{ borderLeft: i > 0 ? "1px solid rgba(255,255,255,0.1)" : "none" }}>
              <p className="text-[9px] uppercase font-bold tracking-wider mb-0.5" style={{ color: "rgba(255,255,255,0.45)" }}>{s.label}</p>
              <p className="text-[13px] font-black tabular-nums" style={{ color: s.color }}>{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── ALERTAS INTELIGENTES ──────────────────────────────────── */}
      <div className="rounded-2xl border p-4 space-y-2"
        style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
        <div className="flex items-center gap-2 mb-3">
          <Zap size={14} style={{ color: "var(--fc-primary)" }} />
          <h3 className="text-[11px] font-bold uppercase tracking-widest" style={{ color: "var(--fc-text-500)" }}>
            Alertas Inteligentes
          </h3>
        </div>
        {alerts.map((a, i) => {
          const s = alertStyle(a.tipo);
          return (
            <div key={i} className="relative flex items-start gap-3 pl-4 pr-3.5 py-3 rounded-xl border overflow-hidden"
              style={{ background: s.bg, borderColor: s.border }}>
              <span className="absolute left-0 top-0 bottom-0 w-1" style={{ background: s.accent }} />
              <span className="shrink-0 flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: s.badge, color: s.accent }}>
                {alertIcon(a.tipo)}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide leading-none mb-1" style={{ color: s.color }}>{s.title}</p>
                <p className="text-[12.5px] font-medium leading-snug" style={{ color: "var(--fc-text-700)" }}>{a.msg}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── SECRETÁRIA: O QUE FAZER AGORA ────────────────────────── */}
      {recentPayments.length > 0 && (
        <div className="rounded-2xl border overflow-hidden"
          style={{ background: "var(--fc-surface)", borderColor: "#fde68a", boxShadow: "0 2px 16px rgba(217,119,6,0.08)" }}>
          {/* Header */}
          <div className="px-5 py-3.5 flex items-center gap-3"
            style={{ background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)", borderBottom: "1px solid #fde68a" }}>
            <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "#fbbf24" }}>
              <Sparkles size={16} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[13px] font-bold text-amber-900">O que fazer agora</h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-200 text-amber-800">Secretária Financeira</span>
              </div>
              <p className="text-[11px] text-amber-700 mt-0.5">
                Pagamentos recentes detectados. Veja como alocar cada recebimento inteligentemente.
              </p>
            </div>
          </div>

          <div className="p-4 space-y-4">
            {recentPayments.map((entry) => {
              const a = {
                funcionarios: Math.round(entry.amount * ALLOC.funcionarios / 100),
                marketing: Math.round(entry.amount * ALLOC.marketing / 100),
                manutencao: Math.round(entry.amount * ALLOC.manutencao / 100),
                reserva: Math.round(entry.amount * ALLOC.reserva / 100),
                livre: Math.round(entry.amount * ALLOC.livre / 100),
              };

              return (
                <div key={entry.id} className="rounded-2xl border overflow-hidden"
                  style={{ borderColor: "var(--fc-border)" }}>
                  {/* Entry header */}
                  <div className="flex items-center gap-3 px-4 py-3" style={{ background: "var(--fc-bg)" }}>
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "var(--fc-green-bg, #f0fdf4)" }}>
                      <DollarSign size={15} style={{ color: "var(--fc-green-dk, #166534)" }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-bold" style={{ color: "var(--fc-text-900)" }}>
                        {entry.source === "payment" ? "Sinal/Pagamento recebido" : "Entrada registrada"}
                        {" · "}
                        <span style={{ color: "var(--fc-green-dk, #166534)" }}>{fmt(entry.amount)}</span>
                      </p>
                      <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>
                        {entry.description} · {new Date(entry.date + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long" })}
                      </p>
                    </div>
                  </div>

                  {/* Allocation breakdown */}
                  <div className="px-4 py-3 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider mb-2.5" style={{ color: "var(--fc-text-300)" }}>
                      Como usar esses {fmt(entry.amount)}:
                    </p>
                    {[
                      { label: "👥 Funcionários", pct: ALLOC.funcionarios, val: a.funcionarios, color: "#7c3aed", bg: "rgba(124,58,237,0.06)", tab: "funcionarios", action: "Ir para Funcionários" },
                      { label: "📣 Marketing", pct: ALLOC.marketing, val: a.marketing, color: "#2563eb", bg: "rgba(37,99,235,0.06)", tab: "reservas", action: "→ Reservas" },
                      { label: "🔧 Manutenção", pct: ALLOC.manutencao, val: a.manutencao, color: "#d97706", bg: "rgba(217,119,6,0.06)", tab: "reservas", action: "→ Reservas" },
                      { label: "🏦 Reserva de emergência", pct: ALLOC.reserva, val: a.reserva, color: "#059669", bg: "rgba(5,150,105,0.06)", tab: "reservas", action: "→ Reservas" },
                    ].map(item => (
                      <div key={item.label} className="flex items-center gap-3 px-3 py-2 rounded-xl"
                        style={{ background: item.bg }}>
                        <span className="text-[12px] font-semibold flex-1" style={{ color: item.color }}>{item.label}</span>
                        <span className="text-[11px] font-medium w-8 shrink-0" style={{ color: "var(--fc-text-400)" }}>{item.pct}%</span>
                        <span className="text-[13px] font-black tabular-nums w-28 text-right shrink-0" style={{ color: item.color }}>{fmt(item.val)}</span>
                        <button onClick={() => onTabChange(item.tab)}
                          className="text-[10px] px-2.5 py-1 rounded-lg font-bold shrink-0 transition-opacity hover:opacity-80"
                          style={{ background: item.color, color: "white" }}>
                          {item.action}
                        </button>
                      </div>
                    ))}
                    {/* Free/operational */}
                    <div className="flex items-center gap-3 px-3 py-2 rounded-xl"
                      style={{ background: "var(--fc-bg)", border: "1px dashed var(--fc-border)" }}>
                      <span className="text-[12px] font-semibold flex-1" style={{ color: "var(--fc-text-700)" }}>✅ Operacional (livre)</span>
                      <span className="text-[11px] font-medium w-8 shrink-0" style={{ color: "var(--fc-text-400)" }}>{ALLOC.livre}%</span>
                      <span className="text-[13px] font-black tabular-nums w-28 text-right shrink-0" style={{ color: "var(--fc-green-dk, #166534)" }}>{fmt(a.livre)}</span>
                      <span className="text-[10px] px-2.5 py-1 rounded-lg font-bold shrink-0" style={{ background: "var(--fc-green-bg, #f0fdf4)", color: "var(--fc-green-dk, #166534)" }}>
                        Pode usar
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            <p className="text-[10px] text-center" style={{ color: "var(--fc-text-300)" }}>
              * Percentuais recomendados para o Espaço Lamoniê. Ajuste nas Reservas conforme sua realidade.
            </p>
          </div>
        </div>
      )}

      {/* ── KPI GRID — PRINCIPAL ─────────────────────────────────── */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Receita do Período", value: fmt(recebidoNoMes), icon: TrendingUp, color: "#166534", bg: "#f0fdf4", border: "#bbf7d0" },
          { label: "Despesas do Período", value: fmt(despesasDoMes), icon: TrendingDown, color: "#be123c", bg: "#fff0f3", border: "#fecdd3" },
          {
            label: "Lucro Líquido",
            value: fmt(lucroDoMes),
            icon: DollarSign,
            color: lucroDoMes >= 0 ? "#166534" : "#be123c",
            bg: lucroDoMes >= 0 ? "#f0fdf4" : "#fff0f3",
            border: lucroDoMes >= 0 ? "#bbf7d0" : "#fecdd3",
          },
          {
            label: "Projeção do Período",
            value: fmt(lucroProjetado),
            icon: Target,
            color: lucroProjetado >= 0 ? "#1d4ed8" : "#be123c",
            bg: lucroProjetado >= 0 ? "#eff6ff" : "#fff0f3",
            border: lucroProjetado >= 0 ? "#bfdbfe" : "#fecdd3",
          },
        ].map(k => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-2xl border p-4"
              style={{ background: k.bg, borderColor: k.border, boxShadow: "var(--fc-shadow-sm)" }}>
              <div className="flex items-center gap-2 mb-2">
                <div className="p-1.5 rounded-lg" style={{ background: "rgba(255,255,255,0.7)" }}>
                  <Icon size={12} style={{ color: k.color }} />
                </div>
                <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: k.color, opacity: 0.75 }}>{k.label}</p>
              </div>
              <p className="text-xl font-black tabular-nums" style={{ color: k.color, letterSpacing: "-0.5px" }}>{k.value}</p>
            </div>
          );
        })}
      </div>

      {/* ── KPI GRID — SECUNDÁRIO (clickable) ───────────────────── */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {[
          { label: "A Receber (Período)", value: fmt(aReceberMesAtual), sub: `${monthContracts.length} evento(s)`, color: "#92400e", bg: "#fffbeb", border: "#fde68a", tab: "recebiveis" },
          { label: "Próximo Mês", value: fmt(aReceberProximoMes), sub: `${nextMonthContracts.length} evento(s)`, color: "var(--fc-primary)", bg: "var(--fc-primary-lt)", border: "rgba(31,77,58,0.18)", tab: "previsao" },
          { label: "Comissões a Pagar", value: fmt(funcFalta), sub: `Pago: ${fmt(empTotalPaid)}`, color: "#7c3aed", bg: "rgba(124,58,237,0.07)", border: "rgba(124,58,237,0.2)", tab: "funcionarios" },
          { label: "Ticket Médio", value: fmt(ticketMedio), sub: `${contractsPaidThisMonth.length} contrato(s)`, color: "var(--fc-text-700)", bg: "var(--fc-surface)", border: "var(--fc-border)", tab: "receitas" },
        ].map(k => (
          <button key={k.label} onClick={() => onTabChange(k.tab)}
            className="rounded-2xl border p-4 text-left transition-all hover:shadow-md group"
            style={{ background: k.bg, borderColor: k.border, boxShadow: "var(--fc-shadow-sm)" }}>
            <div className="flex items-center justify-between mb-1">
              <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: k.color, opacity: 0.75 }}>{k.label}</p>
              <ChevronRight size={12} style={{ color: k.color, opacity: 0.4 }} className="group-hover:opacity-80 transition-opacity" />
            </div>
            <p className="text-xl font-black tabular-nums" style={{ color: k.color, letterSpacing: "-0.5px" }}>{k.value}</p>
            <p className="text-[10px] mt-1" style={{ color: k.color, opacity: 0.55 }}>{k.sub}</p>
          </button>
        ))}
      </div>

      {/* ── CHARTS ───────────────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border p-5"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <h3 className="text-[13px] font-bold mb-4 flex items-center gap-2" style={{ color: "var(--fc-text-900)" }}>
            <BarChart3 size={14} style={{ color: "var(--fc-primary)" }} /> Receita vs Despesa · {periodLabel}
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={evolutionData} barSize={12} barGap={3}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fc-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--fc-text-400)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "var(--fc-text-400)" }} tickFormatter={v => `${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} width={36} />
                <Tooltip
                  formatter={(v: number) => [fmt(v)]}
                  contentStyle={{ fontSize: 11, borderRadius: 8, border: "1px solid var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
                />
                <Bar dataKey="receita" name="Receita" fill="#22c55e" radius={[3, 3, 0, 0]} />
                <Bar dataKey="despesa" name="Despesa" fill="#ef4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border p-5"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <h3 className="text-[13px] font-bold mb-4 flex items-center gap-2" style={{ color: "var(--fc-text-900)" }}>
            <TrendingUp size={14} style={{ color: "var(--fc-primary)" }} /> Evolução do Lucro
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={evolutionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--fc-border)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--fc-text-400)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "var(--fc-text-400)" }} tickFormatter={v => `${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} width={36} />
                <Tooltip
                  formatter={(v: number) => [fmt(v)]}
                  contentStyle={{ fontSize: 11, borderRadius: 8, border: "1px solid var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
                />
                <Line type="monotone" dataKey="lucro" name="Lucro" stroke="var(--fc-primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--fc-primary)" }} />
                <Line type="monotone" dataKey="receita" name="Receita" stroke="#22c55e" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ── MODAL: AJUSTAR SALDO ─────────────────────────────────── */}
      <Dialog open={balanceOpen} onOpenChange={setBalanceOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display">
              <Wallet size={18} className="text-primary" /> Ajustar Saldo em Conta
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="p-3 rounded-xl text-[12px]" style={{ background: "#eff6ff", color: "#1d4ed8" }}>
              Informe o saldo <strong>real</strong> da sua conta bancária agora. O sistema calculará as entradas e saídas a partir de hoje.
            </div>
            <div className="space-y-2">
              <Label>Saldo atual real *</Label>
              <CurrencyInput value={newBalance} onChange={setNewBalance} placeholder="R$ 0,00" />
            </div>
            <div className="space-y-2">
              <Label>Observação (opcional)</Label>
              <Input value={balanceNotes} onChange={e => setBalanceNotes(e.target.value)} placeholder="Ex: Conferido no app do banco" className="rounded-lg h-11" />
            </div>
            <Button onClick={handleSaveBalance} disabled={balanceSaving} className="w-full rounded-lg h-11">
              {balanceSaving ? "Salvando..." : "Confirmar Saldo"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── MODAL: HISTÓRICO DE AJUSTES ──────────────────────────── */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display">
              <History size={18} className="text-primary" /> Histórico de Saldo
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-80 overflow-y-auto py-2">
            {filteredCashAdjustments.length === 0 ? (
              <p className="text-sm text-center text-muted-foreground py-8">Nenhum ajuste de saldo no período selecionado</p>
            ) : filteredCashAdjustments.map(ca => (
              <div key={ca.id} className="flex items-center justify-between p-3 rounded-xl border"
                style={{ background: "var(--fc-bg)", borderColor: "var(--fc-border)" }}>
                <div>
                  <p className="text-sm font-bold" style={{ color: "var(--fc-green-dk, #166534)" }}>{fmt(ca.balance)}</p>
                  {ca.notes && <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>{ca.notes}</p>}
                </div>
                <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>
                  {new Date(ca.adjustment_date + "T12:00:00").toLocaleDateString("pt-BR")}
                </p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
