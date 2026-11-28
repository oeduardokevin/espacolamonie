import { useEffect, useState, useMemo, useCallback } from "react";
import { TabBar } from "@/components/ui/TabBar";
import { supabase } from "@/integrations/supabase/client";
import {
  BarChart3, ArrowUpDown, UserRound, PiggyBank,
  CircleArrowUp as ArrowUpCircle, CircleArrowDown as ArrowDownCircle,
  Landmark, CalendarRange, TrendingUp, Repeat,
} from "lucide-react";
import {
  getPayments, getExpenses, getManualEntries, getContracts, getClients,
  deleteManualEntry, deleteExpense,
} from "@/data/store";
import type { Payment, Expense, ManualEntry, Contract, Client } from "@/types";
import type { FinancialData, FinancialTransaction, CashAdjustment } from "@/components/financial/types";

import FinancialSummary from "@/components/financial/FinancialSummary";
import FinancialCashFlow from "@/components/financial/FinancialCashFlow";
import FinancialRevenue from "@/components/financial/FinancialRevenue";
import FinancialExpenses from "@/components/financial/FinancialExpenses";
import FinancialRecurring from "@/components/financial/FinancialRecurring";
import EmployeesTab from "@/components/EmployeesTab";
import FinancialReserves from "@/components/financial/FinancialReserves";
import FinancialImport from "@/components/financial/FinancialImport";
import FinancialReceivables from "@/components/financial/FinancialReceivables";
import FinancialForecast from "@/components/financial/FinancialForecast";
import FinancialPeriodFilter, { type FinancialPeriodPreset } from "@/components/financial/FinancialPeriodFilter";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import { downloadXlsx, downloadTablePdf, brlNum } from "@/lib/exporters";
import { FileSpreadsheet, FileText as FileTextIcon } from "lucide-react";
import { getAuthUser } from "@/lib/authUser";

export default function Financial() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [manualEntries, setManualEntries] = useState<ManualEntry[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [cashAdjustments, setCashAdjustments] = useState<CashAdjustment[]>([]);
  const [empTotalDue, setEmpTotalDue] = useState(0);
  const [empTotalPaid, setEmpTotalPaid] = useState(0);
  const [activeTab, setActiveTab] = useState("resumo");

  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const monthBounds = () => {
    const now = new Date();
    return {
      start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`,
      end: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, "0")}`,
    };
  };
  const initialBounds = monthBounds();
  const [periodPreset, setPeriodPreset] = useState<FinancialPeriodPreset>("month");
  const [periodStartISO, setPeriodStartISO] = useState(initialBounds.start);
  const [periodEndISO, setPeriodEndISO] = useState(initialBounds.end);

  const applyPreset = (preset: FinancialPeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === "custom" || preset === "all") return;
    const now = new Date();
    let start = new Date(now.getFullYear(), now.getMonth(), 1);
    let end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    if (preset === "year") {
      start = new Date(now.getFullYear(), 0, 1);
      end = new Date(now.getFullYear(), 11, 31);
    } else if (preset.endsWith("d")) {
      const days = Number(preset.replace("d", ""));
      end = now;
      start = new Date(now);
      start.setDate(start.getDate() - days + 1);
    }
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setPeriodStartISO(iso(start));
    setPeriodEndISO(iso(end));
  };

  const load = async () => {
    try {
      const [p, m, e, c, cl] = await Promise.all([
        getPayments(), getManualEntries(), getExpenses(), getContracts(), getClients(),
      ]);
      setPayments(p); setManualEntries(m); setExpenses(e); setContracts(c); setClients(cl);

      // Load cash balance adjustments
      const { data: { user } } = await getAuthUser();
      if (user) {
        const { data: ca } = await (supabase.from("cash_balance_adjustments" as any) as any)
          .select("*").eq("user_id", user.id)
          .order("adjustment_date", { ascending: false })
          .order("created_at", { ascending: false });
        setCashAdjustments((ca as CashAdjustment[]) || []);
      }
    } catch {}
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const handleFocus = () => load();
    const handleVisibility = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Employee totals
  const loadEmployeeData = useCallback(async () => {
    const { data: { user } } = await getAuthUser();
    if (!user) return;
    const mStart = periodPreset === "all" ? null : new Date(`${periodStartISO}T00:00:00`);
    const mEnd = periodPreset === "all" ? null : new Date(`${periodEndISO}T23:59:59`);
    const periodMonthCount = periodPreset === "all"
      ? 1
      : Math.max(1, (mEnd!.getFullYear() - mStart!.getFullYear()) * 12 + mEnd!.getMonth() - mStart!.getMonth() + 1);

    const { data: empData } = await (supabase.from("employees" as any) as any)
      .select("*").eq("user_id", user.id).eq("is_active", true);
    const { data: payData } = await (supabase.from("employee_payments" as any) as any)
      .select("*").eq("user_id", user.id);
    // Fonte única da comissão: employee_commissions (uma linha por funcionário+contrato,
    // já resolvida pelas regras de comissão e excluindo day use). Nunca recalcular aqui.
    const { data: commData } = await (supabase.from("employee_commissions" as any) as any)
      .select("*").eq("user_id", user.id).eq("status", "confirmada");

    const employees = empData || [];
    const empPayments = payData || [];
    const commissions = commData || [];
    const ac = contracts.filter(c => c.status !== "cancelled");
    const contractsInPeriod = new Set(
      ac.filter(c => {
        const d = new Date(c.createdAt); return (!mStart || d >= mStart) && (!mEnd || d <= mEnd);
      }).map(c => c.id)
    );

    let totalDue = 0;
    let totalPaid = 0;
    for (const emp of employees) {
      if (emp.payment_type === "por_contrato") {
        totalDue += commissions
          .filter((c: any) => c.employee_id === emp.id && contractsInPeriod.has(c.contract_id))
          .reduce((s: number, c: any) => s + Number(c.amount), 0);
      } else if (emp.payment_type === "fixo_mensal") totalDue += Number(emp.payment_value) * periodMonthCount;
      totalPaid += empPayments
        .filter((p: any) => p.employee_id === emp.id && (!mStart || new Date(p.date) >= mStart) && (!mEnd || new Date(p.date) <= mEnd))
        .reduce((s: number, p: any) => s + Number(p.amount), 0);
    }

    const linkedExpenses = expenses.filter(e =>
      (e as any).employeeId && (e as any).paid &&
      (() => { const d = new Date((e as any).paidDate || e.date); return (!mStart || d >= mStart) && (!mEnd || d <= mEnd); })()
    );
    totalPaid += linkedExpenses.reduce((s, e) => s + e.amount, 0);

    setEmpTotalDue(totalDue);
    setEmpTotalPaid(totalPaid);
  }, [periodPreset, periodStartISO, periodEndISO, contracts, expenses]);

  useEffect(() => { loadEmployeeData(); }, [loadEmployeeData]);

  // Computed data
  const referenceISO = periodEndISO || todayISO();
  const [year, month] = referenceISO.slice(0, 7).split("-").map(Number);
  const selectedMonth = `${year}-${String(month).padStart(2, "0")}`;
  const periodStart = periodPreset === "all" ? null : new Date(`${periodStartISO}T00:00:00`);
  const periodEnd = periodPreset === "all" ? null : new Date(`${periodEndISO}T23:59:59`);
  const monthStart = periodStart || new Date(0);
  const monthEnd = periodEnd || new Date(8640000000000000);
  const inPeriod = (value: string) => {
    if (periodPreset === "all") return true;
    const date = value.slice(0, 10);
    return date >= periodStartISO && date <= periodEndISO;
  };
  const nextMonthStart = new Date(year, month, 1);
  const nextMonthEnd = new Date(year, month + 1, 0, 23, 59, 59);

  const cancelledContractIds = new Set(contracts.filter(c => c.status === "cancelled").map(c => c.id));
  const activeContracts = contracts.filter(c => c.status !== "cancelled");
  const activePayments = payments.filter(p => !cancelledContractIds.has(p.contractId));

  const contractClientMap = Object.fromEntries(
    contracts.map(c => [c.id, clients.find(cl => cl.id === c.clientId)?.name || "—"])
  );

  const monthContracts = activeContracts.filter(c => {
    return inPeriod(c.eventDate);
  });
  const nextMonthContracts = activeContracts.filter(c => {
    const d = new Date(c.eventDate); return d >= nextMonthStart && d <= nextMonthEnd;
  });

  const aReceberMesAtual = monthContracts.reduce((sum, c) => {
    if (c.paymentStatus === "pending") return sum + c.totalValue;
    if (c.paymentStatus === "deposit_paid") return sum + c.remainingValue;
    return sum;
  }, 0);

  const aReceberProximoMes = nextMonthContracts.reduce((sum, c) => {
    if (c.paymentStatus === "pending") return sum + c.remainingValue;
    if (c.paymentStatus === "deposit_paid") return sum + c.remainingValue;
    return sum;
  }, 0);

  const recebidoNoMes = useMemo(() => {
    const contractsCreated = activeContracts.filter(c => {
      return inPeriod(c.createdAt);
    });
    const sinais = contractsCreated.reduce((sum, c) => {
      if (c.paymentStatus === "deposit_paid" || c.paymentStatus === "paid_full") return sum + c.depositValue;
      return sum;
    }, 0);
    const monthEntries = manualEntries.filter(e => {
      return inPeriod(e.date);
    });
    return sinais + monthEntries.reduce((s, e) => s + e.amount, 0);
  }, [activeContracts, manualEntries, monthStart, monthEnd]);

  const despesasDoMes = useMemo(() => {
    return expenses.filter(e => {
      return inPeriod(e.date);
    }).reduce((s, e) => s + e.amount, 0);
  }, [expenses, monthStart, monthEnd]);

  const lucroDoMes = recebidoNoMes - despesasDoMes - empTotalPaid;

  // Build extrato
  const extrato = useMemo((): FinancialTransaction[] => {
    const mp = activePayments.filter(p => inPeriod(p.date));
    const me = manualEntries.filter(e => inPeriod(e.date));
    const mx = expenses.filter(e => inPeriod(e.date));
    const entries: FinancialTransaction[] = [
      ...mp.map(p => ({ id: p.id, date: p.date, description: p.description || contractClientMap[p.contractId] || "Pagamento", category: "Contrato", amount: p.amount, type: "entrada" as const, source: "payment" as const })),
      ...me.map(e => ({ id: e.id, date: e.date, description: e.description, category: e.category, amount: e.amount, type: "entrada" as const, source: "manual_entry" as const })),
      ...mx.map(e => ({ id: e.id, date: e.date, description: e.description, category: e.category, amount: e.amount, type: "saida" as const, source: "expense" as const })),
    ];
    return entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [activePayments, manualEntries, expenses, contractClientMap, monthStart, monthEnd]);

  const allEntradas = extrato.filter(i => i.type === "entrada");
  const allSaidas = extrato.filter(i => i.type === "saida");

  const formatPeriodDate = (iso: string) => iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR") : "Data não definida";
  const periodLabel = periodPreset === "all" ? "Todo o período" : `${formatPeriodDate(periodStartISO)} a ${formatPeriodDate(periodEndISO)}`;
  const monthLabel = periodLabel;

  const financialData: FinancialData = {
    payments, manualEntries, expenses, contracts, clients,
    activeContracts, activePayments,
    recebidoNoMes, despesasDoMes, lucroDoMes,
    empTotalDue, empTotalPaid,
    monthStart, monthEnd, year, month, selectedMonth, monthLabel,
    periodStart, periodEnd, periodStartISO, periodEndISO, periodLabel, isAllPeriod: periodPreset === "all",
    allEntradas, allSaidas, extrato,
    monthContracts, nextMonthContracts,
    aReceberMesAtual, aReceberProximoMes,
    contractClientMap,
    cashAdjustments,
  };

  const fmtD = (d: string) => new Date(d).toLocaleDateString("pt-BR");
  const exportExcel = () => {
    const rows: (string | number)[][] = [["Data", "Tipo", "Categoria", "Descrição", "Valor"]];
    for (const i of extrato) rows.push([fmtD(i.date), i.type === "entrada" ? "Entrada" : "Saída", i.category, i.description, i.amount]);
    rows.push([], ["", "", "", "Recebido", recebidoNoMes], ["", "", "", "Despesas", despesasDoMes], ["", "", "", "Lucro", lucroDoMes]);
    downloadXlsx(`financeiro-${periodStartISO || "inicio"}-${periodEndISO || "fim"}.xlsx`, [{ name: "Extrato", rows }]);
    toast.success("Excel exportado");
  };
  const exportPdf = () => {
    if (extrato.length === 0) { toast.error("Nenhum lançamento no período"); return; }
    downloadTablePdf(`financeiro-${periodStartISO || "inicio"}-${periodEndISO || "fim"}.pdf`, {
      title: `Financeiro — ${periodLabel}`,
      subtitle: `Recebido ${brlNum(recebidoNoMes)} · Despesas ${brlNum(despesasDoMes)} · Lucro ${brlNum(lucroDoMes)}`,
      columns: ["Data", "Tipo", "Categoria", "Descrição", "Valor"],
      rows: extrato.map(i => [fmtD(i.date), i.type === "entrada" ? "Entrada" : "Saída", i.category, i.description, brlNum(i.amount)]),
      rightAlign: [4],
    });
    toast.success("PDF exportado");
  };

  const handleDeleteEntry = async (item: FinancialTransaction) => {
    try {
      if (item.source === "manual_entry") await deleteManualEntry(item.id);
      else if (item.source === "expense") await deleteExpense(item.id);
      toast.success("Item excluído");
      await load();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const TABS = [
    { id: "resumo",       label: "Resumo",       Icon: BarChart3 },
    { id: "recebiveis",   label: "Recebíveis",   Icon: CalendarRange },
    { id: "previsao",     label: "Previsão",     Icon: TrendingUp },
    { id: "fluxo",        label: "Fluxo",        Icon: ArrowUpDown },
    { id: "receitas",     label: "Receitas",     Icon: ArrowUpCircle },
    { id: "despesas",     label: "Despesas",     Icon: ArrowDownCircle },
    { id: "fixas",        label: "Fixas",        Icon: Repeat },
    { id: "funcionarios", label: "Funcionários", Icon: UserRound },
    { id: "reservas",     label: "Reservas",     Icon: PiggyBank },
    { id: "importar",     label: "Importar",     Icon: Landmark },
  ];

  return (
    <div className="animate-fade-in space-y-6 pb-20 lg:pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight">Financeiro</h1>
          <p className="text-sm text-muted-foreground mt-1">Gestão financeira completa do espaço</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={exportExcel} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors">
            <FileSpreadsheet size={14} className="text-emerald-600" /> Excel
          </button>
          <button onClick={exportPdf} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors">
            <FileTextIcon size={14} className="text-red-500" /> PDF
          </button>
        </div>
      </div>

      <FinancialPeriodFilter
        preset={periodPreset}
        startDate={periodStartISO}
        endDate={periodEndISO}
        label={periodLabel}
        onPresetChange={applyPreset}
        onStartDateChange={(date) => {
          if (!date) return;
          setPeriodPreset("custom");
          setPeriodStartISO(date);
          if (date > periodEndISO) setPeriodEndISO(date);
        }}
        onEndDateChange={(date) => {
          if (!date) return;
          setPeriodPreset("custom");
          setPeriodEndISO(date);
          if (date < periodStartISO) setPeriodStartISO(date);
        }}
        onReset={() => applyPreset("month")}
      />

      {/* Tab bar */}
      <TabBar tabs={TABS} active={activeTab} onChange={setActiveTab} />

      <div className="mt-2">
        {activeTab === "resumo"       && <FinancialSummary data={financialData} onTabChange={setActiveTab} onReload={load} />}
        {activeTab === "recebiveis"   && <FinancialReceivables data={financialData} />}
        {activeTab === "previsao"     && <FinancialForecast data={financialData} />}
        {activeTab === "fluxo"        && <FinancialCashFlow data={financialData} onDeleteEntry={handleDeleteEntry} />}
        {activeTab === "receitas"     && <FinancialRevenue data={financialData} onReload={load} />}
        {activeTab === "despesas"     && <FinancialExpenses data={financialData} onReload={load} />}
        {activeTab === "fixas"        && <FinancialRecurring data={financialData} onReload={load} />}
        {activeTab === "funcionarios" && (
          <EmployeesTab
            selectedMonth={selectedMonth}
            periodStartISO={periodStartISO}
            periodEndISO={periodEndISO}
            periodLabel={periodLabel}
            isAllPeriod={periodPreset === "all"}
            contracts={contracts}
            clients={clients}
          />
        )}
        {activeTab === "reservas"     && <FinancialReserves selectedMonth={selectedMonth} periodLabel={periodLabel} lucroDoMes={lucroDoMes} recebidoNoMes={recebidoNoMes} />}
        {activeTab === "importar"     && (
          <FinancialImport
            contracts={contracts}
            clients={clients}
            payments={payments}
            manualEntries={manualEntries}
            expenses={expenses}
            onReload={load}
          />
        )}
      </div>
    </div>
  );
}
