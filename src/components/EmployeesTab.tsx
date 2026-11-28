import { useEffect, useState } from "react";
import { todayLocalStr } from "@/lib/dateUtils";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyInput } from "@/components/CurrencyInput";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Plus, Trash2, UserRound, DollarSign, Edit, ChevronDown, FileText } from "lucide-react";
import { toast } from "sonner";
import { getAuthUser } from "@/lib/authUser";

const applyPhoneMask = (value: string): string => {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits.length ? `(${digits}` : "";
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const formatPhone = (phone: string): string => {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return phone;
};

const ROLE_OPTIONS = [
  "Marketing", "Atendimento", "Limpeza", "Decoração", "Cozinha", "Segurança", "Manutenção", "Administrativo",
];

const PAYMENT_TYPES: Record<string, string> = {
  por_contrato: "Por contrato fechado",
  fixo_mensal: "Fixo mensal",
  avulso: "Avulso (sob demanda)",
};

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Employee {
  id: string;
  name: string;
  phone: string;
  roles: string[];
  paymentValue: number;
  paymentType: string;
  isActive: boolean;
  createdAt: string;
}

interface EmployeePayment {
  id: string;
  employeeId: string;
  amount: number;
  date: string;
  description: string;
  createdAt: string;
  source?: "employee_payment" | "expense";
}

// Fonte única da comissão (Parte 1 da integração Finora): uma linha por
// (funcionário, contrato), já resolvida pelas regras de comissão. Nunca
// recalcular units × payment_value na tela — ler daqui.
interface EmployeeCommission {
  id: string;
  employeeId: string;
  contractId: string;
  units: number;
  unitValue: number;
  amount: number;
  status: "prevista" | "confirmada" | "paga" | "cancelada";
}

interface Props {
  selectedMonth: string;
  periodStartISO?: string;
  periodEndISO?: string;
  periodLabel?: string;
  isAllPeriod?: boolean;
  contracts: any[];
  clients: any[];
}

export default function EmployeesTab({ selectedMonth, periodStartISO, periodEndISO, periodLabel, isAllPeriod, contracts, clients }: Props) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payments, setPayments] = useState<EmployeePayment[]>([]);
  const [commissions, setCommissions] = useState<EmployeeCommission[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [payModalEmployee, setPayModalEmployee] = useState<Employee | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payDate, setPayDate] = useState(() => todayLocalStr());
  const [payDesc, setPayDesc] = useState("");

  const [form, setForm] = useState({
    name: "", phone: "", roles: [] as string[], paymentValue: 0, paymentType: "por_contrato",
  });

  const [year, month] = selectedMonth.split("-").map(Number);
  const monthStart = isAllPeriod || !periodStartISO ? new Date(0) : new Date(`${periodStartISO}T00:00:00`);
  const monthEnd = isAllPeriod || !periodEndISO ? new Date(8640000000000000) : new Date(`${periodEndISO}T23:59:59`);
  const periodMonthCount = isAllPeriod || !periodStartISO || !periodEndISO
    ? 1
    : Math.max(1, (new Date(`${periodEndISO.slice(0, 7)}-01T12:00:00`).getFullYear() - new Date(`${periodStartISO.slice(0, 7)}-01T12:00:00`).getFullYear()) * 12
      + new Date(`${periodEndISO.slice(0, 7)}-01T12:00:00`).getMonth() - new Date(`${periodStartISO.slice(0, 7)}-01T12:00:00`).getMonth() + 1);
  const inPeriod = (value: string) => isAllPeriod || !periodStartISO || !periodEndISO
    || (value.slice(0, 10) >= periodStartISO && value.slice(0, 10) <= periodEndISO);

  const activeContracts = contracts.filter(c => c.status !== "cancelled");
  
  // All contracts CREATED this month
  const allContractsInMonth = activeContracts.filter(c => {
    return inPeriod(c.createdAt);
  });

  // Only contracts with deposit paid — these count for employee payment
  const contractsInMonth = allContractsInMonth.filter(c => 
    c.paymentStatus === "deposit_paid" || c.paymentStatus === "paid_full"
  );

  // Contracts still pending deposit — shown but not counted yet
  const contractsPendingDeposit = allContractsInMonth.filter(c => 
    c.paymentStatus === "pending"
  );

  // Count multi-day contracts (event_date to event_date_end) as 2 units
  const getContractUnits = (c: any): number => {
    if (c.eventDateEnd && c.eventDateEnd !== c.eventDate) return 2;
    return 1;
  };

  const contractUnitsInMonth = contractsInMonth.reduce((sum, c) => sum + getContractUnits(c), 0);
  const pendingUnits = contractsPendingDeposit.reduce((sum, c) => sum + getContractUnits(c), 0);

  // Comissão real: sempre lida de employee_commissions (nunca recalculada aqui),
  // escopada aos contratos do período por criação (mesmo critério de antes).
  const confirmedContractIds = new Set(contractsInMonth.map(c => c.id));
  const pendingContractIds = new Set(contractsPendingDeposit.map(c => c.id));
  const confirmedCommissions = commissions.filter(c => c.status === "confirmada" && confirmedContractIds.has(c.contractId));
  const pendingCommissions = commissions.filter(c => c.status === "prevista" && pendingContractIds.has(c.contractId));
  // Comissões já confirmadas como recebidas pelo Finora (status = "paga").
  // Escopadas por contrato criado no período, sem depender do payment_status
  // do contrato — quem manda aqui é o status da própria comissão.
  const allContractIdsInMonth = new Set(allContractsInMonth.map(c => c.id));
  const paidCommissions = commissions.filter(c => c.status === "paga" && allContractIdsInMonth.has(c.contractId));

  // Fonte de verdade do estado pago/não-pago de uma comissão por contrato:
  // SEMPRE o status em employee_commissions, nunca pagamentos de diária/salário
  // (employee_payments / despesas). Quem marca "paga" é só o callback do Finora.
  const getEmployeeCommissionsTotal = (empId: string) =>
    [...confirmedCommissions, ...paidCommissions]
      .filter(c => c.employeeId === empId)
      .reduce((s, c) => s + c.amount, 0);

  const getEmployeeCommissionsReceived = (empId: string) =>
    paidCommissions.filter(c => c.employeeId === empId).reduce((s, c) => s + c.amount, 0);

  const loadEmployees = async () => {
    const { data: { user } } = await getAuthUser();
    if (!user) return;

    const { data: empData } = await (supabase.from("employees" as any) as any)
      .select("*").eq("user_id", user.id).order("created_at", { ascending: false });
    
    const { data: payData } = await (supabase.from("employee_payments" as any) as any)
      .select("*").eq("user_id", user.id);

    const { data: commData } = await (supabase.from("employee_commissions" as any) as any)
      .select("*").eq("user_id", user.id);

    // Also load expenses linked to employees (paid) — these count as employee payments too
    const { data: expData } = await supabase.from("expenses")
      .select("*").eq("user_id", user.id).not("employee_id", "is", null).eq("paid", true);

    setEmployees((empData || []).map((e: any) => ({
      id: e.id, name: e.name, phone: e.phone, roles: e.roles || [],
      paymentValue: Number(e.payment_value), paymentType: e.payment_type,
      isActive: e.is_active, createdAt: e.created_at,
    })));

    const fromEmpTable: EmployeePayment[] = (payData || []).map((p: any) => ({
      id: p.id, employeeId: p.employee_id, amount: Number(p.amount),
      date: p.date, description: p.description, createdAt: p.created_at,
      source: "employee_payment" as const,
    }));

    const fromExpenses: EmployeePayment[] = (expData || []).map((e: any) => ({
      id: e.id, employeeId: e.employee_id, amount: Number(e.amount),
      date: e.paid_date || e.date, description: e.description || "Despesa vinculada",
      createdAt: e.created_at, source: "expense" as const,
    }));

    setPayments([...fromEmpTable, ...fromExpenses]);

    setCommissions((commData || []).map((c: any) => ({
      id: c.id, employeeId: c.employee_id, contractId: c.contract_id,
      units: c.units, unitValue: Number(c.unit_value), amount: Number(c.amount),
      status: c.status,
    })));
  };

  useEffect(() => { loadEmployees(); }, []);

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error("Informe o nome"); return; }
    if (form.roles.length === 0) { toast.error("Selecione pelo menos um cargo"); return; }
    const { data: { user } } = await getAuthUser();
    if (!user) return;

    const payload = {
      user_id: user.id, name: form.name, phone: form.phone,
      roles: form.roles, payment_value: form.paymentValue,
      payment_type: form.paymentType, updated_at: new Date().toISOString(),
    };

    if (editId) {
      await (supabase.from("employees" as any) as any).update(payload).eq("id", editId);
      toast.success("Funcionário atualizado");
    } else {
      await (supabase.from("employees" as any) as any).insert(payload);
      toast.success("Funcionário cadastrado");
    }
    setAddOpen(false);
    setEditId(null);
    setForm({ name: "", phone: "", roles: [], paymentValue: 0, paymentType: "por_contrato" });
    await loadEmployees();
  };

  const handleDelete = async (id: string) => {
    await (supabase.from("employees" as any) as any).delete().eq("id", id);
    toast.success("Funcionário removido");
    await loadEmployees();
  };

  const handleAddPayment = async () => {
    if (!payModalEmployee || payAmount <= 0) { toast.error("Informe um valor"); return; }
    const { data: { user } } = await getAuthUser();
    if (!user) return;

    await (supabase.from("employee_payments" as any) as any).insert({
      user_id: user.id, employee_id: payModalEmployee.id,
      amount: payAmount, date: payDate,
      description: payDesc || `Pagamento ${payModalEmployee.name}`,
    });
    toast.success("Pagamento registrado");
    setPayModalEmployee(null);
    setPayAmount(0);
    setPayDesc("");
    await loadEmployees();
  };

  const handleDeletePayment = async (id: string, source?: string) => {
    if (source === "expense") {
      await supabase.from("expenses").delete().eq("id", id);
    } else {
      await (supabase.from("employee_payments" as any) as any).delete().eq("id", id);
    }
    toast.success("Pagamento removido");
    await loadEmployees();
  };

  const openEdit = (emp: Employee) => {
    setForm({ name: emp.name, phone: emp.phone, roles: emp.roles, paymentValue: emp.paymentValue, paymentType: emp.paymentType });
    setEditId(emp.id);
    setAddOpen(true);
  };

  const toggleRole = (role: string) => {
    setForm(f => ({
      ...f,
      roles: f.roles.includes(role) ? f.roles.filter(r => r !== role) : [...f.roles, role],
    }));
  };

  const getEmployeeTotal = (emp: Employee) => {
    if (emp.paymentType === "por_contrato") {
      // Só o que ainda está para receber (confirmada) + o que já foi
      // recebido (paga) — nunca soma pagamento de diária/salário aqui.
      return getEmployeeCommissionsTotal(emp.id);
    }
    if (emp.paymentType === "fixo_mensal") return emp.paymentValue * periodMonthCount;
    return 0;
  };

  // "Pago" para funcionário por_contrato vem exclusivamente do status das
  // comissões (paga), nunca de employee_payments/despesas — essas são
  // diária/salário, uma conta separada que não quita comissão nenhuma.
  const getEmployeePaid = (emp: Employee | string) => {
    const empId = typeof emp === "string" ? emp : emp.id;
    const paymentType = typeof emp === "string" ? undefined : emp.paymentType;
    if (paymentType === "por_contrato") return getEmployeeCommissionsReceived(empId);
    return payments
      .filter(p => p.employeeId === empId && inPeriod(p.date))
      .reduce((s, p) => s + p.amount, 0);
  };

  const totalDevido = employees.filter(e => e.isActive).reduce((s, e) => s + getEmployeeTotal(e), 0);
  const totalPago = employees.filter(e => e.isActive).reduce((s, e) => s + getEmployeePaid(e), 0);

  const pctGeral = totalDevido > 0 ? Math.min(100, Math.round((totalPago / totalDevido) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* ── PAINEL DE SAÚDE GERAL ── */}
      <div className="rounded-2xl border overflow-hidden" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[15px] font-bold" style={{ color: "var(--fc-text-900)" }}>Controle de Pagamentos</h2>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--fc-text-500)" }}>
                {contractUnitsInMonth} diária{contractUnitsInMonth !== 1 ? "s" : ""} ({contractsInMonth.length} contrato{contractsInMonth.length !== 1 ? "s" : ""}) · {periodLabel || selectedMonth.slice(0, 7)}
                {pendingUnits > 0 && <span className="text-amber-500 ml-2">· +{pendingUnits} aguardando sinal</span>}
              </p>
            </div>
            <Button
              onClick={() => { setEditId(null); setForm({ name: "", phone: "", roles: [], paymentValue: 0, paymentType: "por_contrato" }); setAddOpen(true); }}
              className="gap-2 rounded-xl h-9 text-xs shrink-0"
            >
              <Plus size={14} /> Novo
            </Button>
          </div>
          {/* Progress bar global */}
          <div>
            <div className="flex justify-between text-[11px] mb-1.5">
              <span style={{ color: "var(--fc-text-500)" }}>Progresso do mês</span>
              <span className="font-bold" style={{ color: pctGeral >= 100 ? "var(--fc-green-dk)" : "var(--fc-text-700)" }}>{pctGeral}%</span>
            </div>
            <div className="h-2.5 rounded-full overflow-hidden" style={{ background: "var(--fc-border)" }}>
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{ width: `${pctGeral}%`, background: pctGeral >= 100 ? "var(--fc-green)" : "linear-gradient(90deg, var(--fc-primary), #2a9d8f)" }}
              />
            </div>
          </div>
        </div>
        {/* Stats row */}
        <div className="grid grid-cols-4 divide-x" style={{ borderTop: "1px solid var(--fc-border)" }}>
          {[
            { label: "Funcionários", value: String(employees.filter(e => e.isActive).length), color: "var(--fc-text-900)" },
            { label: "A Pagar", value: fmt(totalDevido), color: "var(--fc-yellow-dk)" },
            { label: "Pago", value: fmt(totalPago), color: "var(--fc-green-dk)" },
            { label: "Falta", value: fmt(Math.max(0, totalDevido - totalPago)), color: totalDevido > totalPago ? "var(--fc-pink-dk)" : "var(--fc-green-dk)" },
          ].map(s => (
            <div key={s.label} className="p-3 text-center">
              <p className="text-[9px] uppercase font-semibold tracking-wider mb-1" style={{ color: "var(--fc-text-300)" }}>{s.label}</p>
              <p className="text-sm font-black tabular-nums leading-none" style={{ color: s.color }}>{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── LISTA DE FUNCIONÁRIOS ── */}
      <div className="space-y-3">
        {employees.length === 0 && (
          <div className="rounded-2xl border p-10 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
            <UserRound size={32} className="mx-auto mb-3" style={{ color: "var(--fc-text-300)" }} />
            <p className="text-sm font-semibold" style={{ color: "var(--fc-text-700)" }}>Nenhum funcionário cadastrado</p>
            <p className="text-xs mt-1" style={{ color: "var(--fc-text-400)" }}>Clique em "Novo" para começar</p>
          </div>
        )}
        {employees.map(emp => {
          const total = getEmployeeTotal(emp);
          const paid = getEmployeePaid(emp);
          const remaining = Math.max(0, total - paid);
          const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
          const isFullyPaid = total > 0 && pct >= 100;
          const isPartial = paid > 0 && !isFullyPaid;
          const empPayments = payments.filter(p => p.employeeId === emp.id && inPeriod(p.date));

          return (
            <div key={emp.id} className="rounded-2xl border overflow-hidden transition-shadow hover:shadow-md" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
              {/* Card header */}
              <div className="flex items-start gap-4 p-4">
                {/* Avatar com anel de progresso SVG */}
                <div className="relative shrink-0 w-12 h-12">
                  <svg width="48" height="48" viewBox="0 0 48 48" className="absolute inset-0">
                    <circle cx="24" cy="24" r="20" fill="none" stroke="var(--fc-border)" strokeWidth="3.5" />
                    {total > 0 && (
                      <circle cx="24" cy="24" r="20" fill="none"
                        stroke={isFullyPaid ? "var(--fc-green)" : "var(--fc-primary)"}
                        strokeWidth="3.5"
                        strokeDasharray={`${(pct / 100) * 125.66} 125.66`}
                        strokeDashoffset="31.4"
                        strokeLinecap="round"
                        transform="rotate(-90 24 24)"
                        style={{ transition: "stroke-dasharray 0.7s ease" }}
                      />
                    )}
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <UserRound size={16} style={{ color: "var(--fc-text-400)" }} />
                  </div>
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-[15px] truncate" style={{ color: "var(--fc-text-900)" }}>{emp.name}</h3>
                    {isFullyPaid ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold" style={{ background: "var(--fc-green-bg)", color: "var(--fc-green-dk)" }}>Pago ✓</span>
                    ) : isPartial ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold" style={{ background: "var(--fc-yellow-bg)", color: "var(--fc-yellow-dk)" }}>Parcial</span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold" style={{ background: "var(--fc-border)", color: "var(--fc-text-500)" }}>Pendente</span>
                    )}
                  </div>
                  {emp.phone && <p className="text-[11px] mt-0.5" style={{ color: "var(--fc-text-400)" }}>{formatPhone(emp.phone)}</p>}
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {emp.roles.map(role => (
                      <span key={role} className="text-[10px] px-1.5 py-0.5 rounded-md font-medium" style={{ background: "var(--fc-bg)", color: "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{role}</span>
                    ))}
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium" style={{ background: "rgba(139,92,246,0.08)", color: "#7c3aed", border: "1px solid rgba(139,92,246,0.2)" }}>
                      {PAYMENT_TYPES[emp.paymentType]}
                    </span>
                  </div>
                  {/* Progress bar */}
                  {total > 0 && (
                    <div className="mt-2.5">
                      <div className="flex justify-between text-[10px] mb-1">
                        <span style={{ color: "var(--fc-text-400)" }}>{fmt(paid)} pago</span>
                        <span className="font-bold" style={{ color: "var(--fc-text-700)" }}>{pct}% de {fmt(total)}</span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--fc-border)" }}>
                        <div className="h-full rounded-full transition-all duration-700"
                          style={{ width: `${pct}%`, background: isFullyPaid ? "var(--fc-green)" : "var(--fc-primary)" }} />
                      </div>
                    </div>
                  )}
                  {emp.paymentType === "por_contrato" && (
                    <p className="text-[10px] mt-1" style={{ color: "var(--fc-text-300)" }}>
                      {contractUnitsInMonth}× {fmt(emp.paymentValue)} por diária
                    </p>
                  )}
                </div>

                {/* Valor + ações */}
                <div className="shrink-0 flex flex-col items-end gap-2">
                  <div className="text-right">
                    <p className="text-lg font-black tabular-nums leading-none" style={{ color: remaining > 0 ? "var(--fc-pink-dk)" : "var(--fc-green-dk)", letterSpacing: "-0.5px" }}>
                      {remaining > 0 ? fmt(remaining) : fmt(total)}
                    </p>
                    <p className="text-[10px] mt-0.5" style={{ color: "var(--fc-text-400)" }}>{remaining > 0 ? "a pagar" : "pago"}</p>
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" className="h-8 gap-1 text-xs rounded-lg" onClick={() => { setPayModalEmployee(emp); setPayAmount(0); setPayDesc(""); setPayDate(todayLocalStr()); }}>
                      <DollarSign size={12} /> Pagar
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 rounded-lg" onClick={() => openEdit(emp)}>
                      <Edit size={13} />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost" className="h-8 w-8 p-0 rounded-lg text-destructive hover:text-destructive">
                          <Trash2 size={13} />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Excluir {emp.name}?</AlertDialogTitle>
                          <AlertDialogDescription>Todos os pagamentos também serão removidos.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(emp.id)} className="bg-destructive text-destructive-foreground">Excluir</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </div>

              {/* Contratos vinculados — sempre lendo employee_commissions (já
                  resolvida pelas regras de comissão; day use nunca aparece aqui) */}
              {(() => {
                const myConfirmed = confirmedCommissions.filter(c => c.employeeId === emp.id);
                const myPending = pendingCommissions.filter(c => c.employeeId === emp.id);
                const myPaid = paidCommissions.filter(c => c.employeeId === emp.id);
                if (emp.paymentType !== "por_contrato" || (myConfirmed.length === 0 && myPending.length === 0 && myPaid.length === 0)) return null;
                const myPaidTotal = myPaid.reduce((s, c) => s + c.amount, 0);
                return (
                  <Collapsible>
                    <CollapsibleTrigger asChild>
                      <button className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-medium transition-colors hover:bg-black/[0.02]"
                        style={{ borderTop: "1px solid var(--fc-border)", color: "var(--fc-text-500)" }}>
                        <span className="flex items-center gap-1.5">
                          <FileText size={11} />
                          {myConfirmed.length} contrato{myConfirmed.length !== 1 ? "s" : ""} a receber
                          {myPending.length > 0 && <span className="text-amber-500">· {myPending.length} aguardando sinal</span>}
                          {myPaid.length > 0 && <span style={{ color: "#7c3aed" }}>· {myPaid.length} recebida{myPaid.length !== 1 ? "s" : ""} ({fmt(myPaidTotal)})</span>}
                        </span>
                        <ChevronDown size={13} />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="px-4 pb-3 space-y-1.5">
                        {myPaid.map(comm => {
                          const c = contracts.find(cc => cc.id === comm.contractId);
                          if (!c) return null;
                          const client = clients.find(cl => cl.id === c.clientId);
                          return (
                            <div key={comm.id} className="flex items-center justify-between p-2 rounded-lg text-xs" style={{ border: "1px solid rgba(124,58,237,0.2)", background: "rgba(124,58,237,0.05)" }}>
                              <div className="min-w-0 flex-1">
                                <p className="font-medium truncate">{client?.name || "Cliente"}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {new Date(c.eventDate + "T12:00:00").toLocaleDateString("pt-BR")}
                                  {c.eventDateEnd && c.eventDateEnd !== c.eventDate && <> → {new Date(c.eventDateEnd + "T12:00:00").toLocaleDateString("pt-BR")}</>}
                                  {" · "}{c.eventType}
                                </p>
                              </div>
                              <div className="text-right shrink-0 ml-2">
                                <p className="font-bold" style={{ color: "#7c3aed" }}>{fmt(comm.amount)}</p>
                                <span className="text-[9px]" style={{ color: "#7c3aed" }}>Recebida ✓ · confirmado no Finora</span>
                              </div>
                            </div>
                          );
                        })}
                        {myConfirmed.map(comm => {
                          const c = contracts.find(cc => cc.id === comm.contractId);
                          if (!c) return null;
                          const client = clients.find(cl => cl.id === c.clientId);
                          return (
                            <div key={comm.id} className="flex items-center justify-between p-2 rounded-lg border border-success/20 bg-success/5 text-xs">
                              <div className="min-w-0 flex-1">
                                <p className="font-medium truncate">{client?.name || "Cliente"}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {new Date(c.eventDate + "T12:00:00").toLocaleDateString("pt-BR")}
                                  {c.eventDateEnd && c.eventDateEnd !== c.eventDate && <> → {new Date(c.eventDateEnd + "T12:00:00").toLocaleDateString("pt-BR")}</>}
                                  {" · "}{c.eventType}
                                </p>
                              </div>
                              <div className="text-right shrink-0 ml-2">
                                <p className="font-bold text-success">{fmt(comm.amount)}</p>
                                <span className="text-[9px] text-success">{comm.units > 1 ? `${comm.units} diárias` : "A receber"}</span>
                              </div>
                            </div>
                          );
                        })}
                        {myPending.map(comm => {
                          const c = contracts.find(cc => cc.id === comm.contractId);
                          if (!c) return null;
                          const client = clients.find(cl => cl.id === c.clientId);
                          return (
                            <div key={comm.id} className="flex items-center justify-between p-2 rounded-lg border border-amber-500/20 bg-amber-500/5 text-xs opacity-70">
                              <div className="min-w-0 flex-1">
                                <p className="font-medium truncate">{client?.name || "Cliente"}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {new Date(c.eventDate + "T12:00:00").toLocaleDateString("pt-BR")}
                                  {c.eventDateEnd && c.eventDateEnd !== c.eventDate && <> → {new Date(c.eventDateEnd + "T12:00:00").toLocaleDateString("pt-BR")}</>}
                                </p>
                              </div>
                              <div className="text-right shrink-0 ml-2">
                                <p className="font-bold text-amber-600">{fmt(comm.amount)}</p>
                                <span className="text-[9px] text-amber-600">Aguardando sinal</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                );
              })()}

              {/* Pagamentos do mês */}
              {empPayments.length > 0 && (
                <div className="px-4 pb-4 space-y-1.5" style={{ borderTop: "1px solid var(--fc-border)", paddingTop: "12px" }}>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={{ color: "var(--fc-text-300)" }}>Pagamentos registrados</p>
                  {empPayments.map(p => (
                    <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl text-sm" style={{ background: "var(--fc-bg)", border: "1px solid var(--fc-border)" }}>
                      <div>
                        <p className="text-xs font-medium" style={{ color: "var(--fc-text-700)" }}>{p.description}</p>
                        <p className="text-[10px]" style={{ color: "var(--fc-text-400)" }}>{new Date(p.date + "T12:00:00").toLocaleDateString("pt-BR")}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold tabular-nums" style={{ color: "var(--fc-green-dk)" }}>{fmt(p.amount)}</p>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <button className="w-6 h-6 flex items-center justify-center rounded-lg transition-colors hover:bg-destructive/10" style={{ color: "var(--fc-text-300)" }}>
                              <Trash2 size={11} />
                            </button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Excluir pagamento?</AlertDialogTitle>
                              <AlertDialogDescription>"{p.description}" de {fmt(p.amount)} será removido.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeletePayment(p.id, p.source)} className="bg-destructive text-destructive-foreground">Excluir</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── MODAIS ── (sem alteração na lógica) */}
      {/* Modal add/edit */}
      <Dialog open={addOpen} onOpenChange={(open) => { if (!open) { setEditId(null); } setAddOpen(open); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl flex items-center gap-2">
              <UserRound size={20} className="text-violet-500" />
              {editId ? "Editar Funcionário" : "Novo Funcionário"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Nome *</Label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Nome do funcionário" className="rounded-lg h-11" />
            </div>
            <div className="space-y-2">
              <Label>Telefone</Label>
              <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: applyPhoneMask(e.target.value) }))} placeholder="(31) 99999-9999" className="rounded-lg h-11" />
            </div>
            <div className="space-y-2">
              <Label>Cargos *</Label>
              <div className="flex flex-wrap gap-2">
                {ROLE_OPTIONS.map(role => (
                  <button key={role} type="button" onClick={() => toggleRole(role)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${form.roles.includes(role) ? "bg-violet-500 text-white border-violet-500" : "bg-card border-border text-muted-foreground hover:border-violet-500/50"}`}>
                    {role}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Tipo de pagamento</Label>
              <Select value={form.paymentType} onValueChange={v => setForm(f => ({ ...f, paymentType: v }))}>
                <SelectTrigger className="rounded-lg h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="por_contrato">Por contrato fechado</SelectItem>
                  <SelectItem value="fixo_mensal">Fixo mensal</SelectItem>
                  <SelectItem value="avulso">Avulso (sob demanda)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{form.paymentType === "por_contrato" ? "Valor por contrato" : form.paymentType === "fixo_mensal" ? "Valor mensal" : "Valor padrão"}</Label>
              <CurrencyInput value={form.paymentValue} onChange={v => setForm(f => ({ ...f, paymentValue: v }))} placeholder="R$ 0,00" />
              {form.paymentType === "avulso" && <p className="text-[10px] text-muted-foreground">Para funcionários avulsos, registre cada pagamento individualmente.</p>}
            </div>
            <Button onClick={handleSave} className="w-full rounded-lg h-11 text-base mt-2">
              {editId ? "Salvar Alterações" : "Cadastrar Funcionário"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal pagar */}
      <Dialog open={!!payModalEmployee} onOpenChange={(open) => { if (!open) setPayModalEmployee(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-lg flex items-center gap-2">
              <DollarSign size={18} className="text-success" />
              Pagar {payModalEmployee?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Valor *</Label>
              <CurrencyInput value={payAmount} onChange={setPayAmount} placeholder="R$ 0,00" />
            </div>
            <div className="space-y-2">
              <Label>Data</Label>
              <Input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} className="rounded-lg h-11" />
            </div>
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Input value={payDesc} onChange={e => setPayDesc(e.target.value)} placeholder="Ex: Pagamento semanal" className="rounded-lg h-11" />
            </div>
            <Button onClick={handleAddPayment} className="w-full rounded-lg h-11">Registrar Pagamento</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
