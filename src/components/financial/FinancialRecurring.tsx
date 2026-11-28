import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyInput } from "@/components/CurrencyInput";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Repeat, Plus, Pencil, Trash2, Check, Zap, TrendingUp, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import {
  getRecurringExpenses, addRecurringExpense, updateRecurringExpense, deleteRecurringExpense,
  getRecurringRuns, launchRecurring, type RecurringExpense,
} from "@/data/store";
import type { FinancialData } from "./types";

const EXPENSE_CATEGORIES = [
  "Energia (CEMIG)", "Água (COPASA)", "Internet", "Luz", "Água", "Cartão de crédito",
  "Empréstimo", "Limpeza", "Funcionários", "Manutenção", "Compras", "Marketing", "Aluguel", "Outros",
];
const PAYMENT_METHODS = ["Pix", "Boleto", "Cartão de crédito", "Débito automático", "Dinheiro", "Transferência", "Outro"];
const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nextMonth = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const emptyTpl = {
  description: "",
  category: "Outros",
  amount: 0,
  due_day: 5,
  payment_method: "Boleto",
  total_installments: null as number | null,
};

export default function FinancialRecurring({ data, onReload }: { data: FinancialData; onReload: () => void }) {
  const { expenses, selectedMonth, periodStartISO, periodEndISO, periodLabel, isAllPeriod } = data;
  const [templates, setTemplates] = useState<RecurringExpense[]>([]);
  const [runs, setRuns] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringExpense | null>(null);
  const [form, setForm] = useState(emptyTpl);
  const [launchTarget, setLaunchTarget] = useState<RecurringExpense | null>(null);
  const [launchAmount, setLaunchAmount] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<RecurringExpense | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [tpls, r] = await Promise.all([getRecurringExpenses(), getRecurringRuns(selectedMonth)]);
      setTemplates(tpls);
      setRuns(r);
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [selectedMonth]);

  const openNew = () => { setEditing(null); setForm(emptyTpl); setFormOpen(true); };
  const openEdit = (t: RecurringExpense) => {
    setEditing(t);
    setForm({
      description: t.description,
      category: t.category,
      amount: t.amount,
      due_day: t.dueDay,
      payment_method: t.paymentMethod,
      total_installments: t.totalInstallments,
    });
    setFormOpen(true);
  };

  const saveTpl = async () => {
    if (!form.description.trim()) { toast.error("Informe a descrição"); return; }
    try {
      if (editing) await updateRecurringExpense(editing.id, form);
      else await addRecurringExpense(form);
      toast.success("Despesa fixa salva");
      setFormOpen(false);
      await load();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const doLaunch = async () => {
    if (!launchTarget) return;
    try {
      await launchRecurring(launchTarget, selectedMonth, launchAmount);
      const installment = launchTarget.totalInstallments ? ` · parcela ${launchTarget.paidInstallments + 1}/${launchTarget.totalInstallments}` : "";
      toast.success(`${launchTarget.description} paga${installment}`);
      setLaunchTarget(null);
      await load();
      onReload();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const launchAllPending = async () => {
    const pending = templates.filter((t) => t.active && !runs.has(t.id) && (!t.lastPaidMonth || nextMonth(t.lastPaidMonth) === selectedMonth));
    if (pending.length === 0) { toast.info("Nenhuma fixa pendente neste mês"); return; }
    try {
      for (const t of pending) await launchRecurring(t, selectedMonth, t.amount);
      toast.success(`${pending.length} despesa(s) fixa(s) paga(s)`);
      await load();
      onReload();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const monthLabelShort = (() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    return new Date(y, m - 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  })();

  // ─── Category averages in selected period ───
  const categoryStats = useMemo(() => {
    const byCat: Record<string, { total: number; count: number; last: number; lastDate: string; perMonth: Record<string, number> }> = {};
    for (const e of expenses) {
      if (!isAllPeriod && (e.date < periodStartISO || e.date > periodEndISO)) continue;
      const mk = (e.date || "").slice(0, 7);
      const c = e.category || "Outros";
      const s = byCat[c] || { total: 0, count: 0, last: 0, lastDate: "", perMonth: {} };
      s.total += e.amount;
      s.count += 1;
      s.perMonth[mk] = (s.perMonth[mk] || 0) + e.amount;
      if (e.date > s.lastDate) { s.lastDate = e.date; s.last = e.amount; }
      byCat[c] = s;
    }
    return Object.entries(byCat)
      .map(([category, s]) => {
        const activeMonths = Object.keys(s.perMonth).length || 1;
        return { category, total: s.total, avg: s.total / activeMonths, last: s.last, months: activeMonths };
      })
      .sort((a, b) => b.total - a.total);
  }, [expenses, isAllPeriod, periodStartISO, periodEndISO]);

  const canPayInSelectedMonth = (t: RecurringExpense) => !t.lastPaidMonth || nextMonth(t.lastPaidMonth) === selectedMonth;
  const pendingCount = templates.filter((t) => t.active && !runs.has(t.id) && canPayInSelectedMonth(t)).length;
  const installmentLabel = (t: RecurringExpense) => {
    if (!t.totalInstallments) return null;
    if (!t.active) return `Parcelamento concluído: ${t.totalInstallments}/${t.totalInstallments}`;
    return `Próxima parcela: ${t.paidInstallments + 1}/${t.totalInstallments}`;
  };

  return (
    <div className="space-y-6">
      {/* ─── Despesas Fixas ─── */}
      <div className="rounded-2xl border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2" style={{ color: "var(--fc-text-900)" }}>
              <Repeat size={18} style={{ color: "var(--fc-primary)" }} /> Despesas Fixas
            </h2>
            <p className="text-xs" style={{ color: "var(--fc-text-400)" }}>Contas e parcelas de {monthLabelShort}</p>
          </div>
          <div className="flex gap-2">
            {pendingCount > 0 && (
              <Button size="sm" onClick={launchAllPending} className="gap-1.5 h-8 text-xs rounded-lg">
                <Zap size={13} /> Pagar pendentes ({pendingCount})
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={openNew} className="gap-1.5 h-8 text-xs rounded-lg">
              <Plus size={13} /> Nova fixa
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Carregando…</p>
        ) : templates.length === 0 ? (
          <div className="text-center py-10">
            <Repeat size={32} className="mx-auto mb-3 text-muted-foreground/30" />
            <p className="text-sm font-semibold" style={{ color: "var(--fc-text-700)" }}>Nenhuma despesa fixa cadastrada</p>
            <p className="text-xs mt-1 text-muted-foreground">Cadastre internet, luz (CEMIG), água, cartão, empréstimo… e lance todo mês com 1 clique.</p>
            <Button size="sm" onClick={openNew} className="gap-1.5 mt-4 rounded-lg"><Plus size={14} /> Nova despesa fixa</Button>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {templates.map((t) => {
              const launched = runs.has(t.id);
              const canPay = canPayInSelectedMonth(t);
              return (
                <div key={t.id} className="rounded-xl border p-3 flex items-center gap-3" style={{ borderColor: "var(--fc-border)", background: launched ? "var(--fc-bg)" : "var(--fc-surface)" }}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold truncate">{t.description}</p>
                      {!t.active && <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">inativa</span>}
                    </div>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                      <span className="px-1.5 py-0.5 rounded bg-muted">{t.category}</span>
                      <CalendarClock size={11} /> vence dia {t.dueDay} · {fmt(t.amount)}
                    </p>
                    {installmentLabel(t) && (
                      <p className="text-[11px] mt-1 font-medium" style={{ color: "var(--fc-primary)" }}>
                        {installmentLabel(t)}
                      </p>
                    )}
                    {t.active && !launched && !canPay && t.lastPaidMonth && (
                      <p className="text-[11px] mt-1 text-muted-foreground">
                        Próximo pagamento em {nextMonth(t.lastPaidMonth).split("-").reverse().join("/")}
                      </p>
                    )}
                  </div>
                  {launched ? (
                    <span className="text-[11px] font-semibold text-success flex items-center gap-1 shrink-0"><Check size={13} /> Paga</span>
                  ) : (
                    <Button size="sm" className="h-8 text-xs rounded-lg shrink-0" onClick={() => { setLaunchTarget(t); setLaunchAmount(t.amount); }} disabled={!t.active || !canPay}>
                      Pagar
                    </Button>
                  )}
                  <button onClick={() => openEdit(t)} className="p-1.5 rounded-md hover:bg-muted text-muted-foreground shrink-0"><Pencil size={13} /></button>
                  <button onClick={() => setDeleteTarget(t)} className="p-1.5 rounded-md hover:bg-destructive/10 text-destructive shrink-0"><Trash2 size={13} /></button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ─── Médias por categoria ─── */}
      <div className="rounded-2xl border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
        <div className="mb-4">
          <h2 className="font-bold text-base flex items-center gap-2" style={{ color: "var(--fc-text-900)" }}>
            <TrendingUp size={18} style={{ color: "var(--fc-primary)" }} /> Médias por categoria
          </h2>
          <p className="text-xs" style={{ color: "var(--fc-text-400)" }}>Quanto gasta por mês em cada categoria · {periodLabel}</p>
        </div>
        {categoryStats.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Sem despesas no período selecionado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left py-2 font-medium">Categoria</th>
                  <th className="text-right py-2 font-medium">Média/mês</th>
                  <th className="text-right py-2 font-medium hidden sm:table-cell">Último</th>
                  <th className="text-right py-2 font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {categoryStats.map((s) => (
                  <tr key={s.category} className="border-b border-border/50">
                    <td className="py-2.5 font-medium">{s.category}</td>
                    <td className="py-2.5 text-right tabular-nums font-bold" style={{ color: "var(--fc-primary)" }}>{fmt(s.avg)}</td>
                    <td className="py-2.5 text-right tabular-nums text-muted-foreground hidden sm:table-cell">{fmt(s.last)}</td>
                    <td className="py-2.5 text-right tabular-nums">{fmt(s.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Template form modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: "var(--fc-primary-lt)" }}>
                <Repeat size={19} style={{ color: "var(--fc-primary)" }} />
              </div>
              <div>
                <DialogTitle className="font-display text-xl">{editing ? "Editar despesa fixa" : "Nova despesa fixa"}</DialogTitle>
                <p className="text-xs text-muted-foreground mt-1">Cadastre uma conta recorrente ou compra parcelada</p>
              </div>
            </div>
          </DialogHeader>
          <div className="grid gap-4 mt-2">
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Descrição</Label>
              <Input value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Ex: Internet Vivo, Cartão Nubank, Empréstimo..." className="rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Categoria</Label>
                <Select value={form.category} onValueChange={(v) => setForm((p) => ({ ...p, category: v }))}>
                  <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>{EXPENSE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Valor estimado</Label>
                <CurrencyInput value={form.amount} onChange={(v) => setForm((p) => ({ ...p, amount: v }))} placeholder="R$ 0,00" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Dia do vencimento</Label>
                <Input type="number" min={1} max={31} value={form.due_day} onChange={(e) => setForm((p) => ({ ...p, due_day: Math.min(31, Math.max(1, Number(e.target.value) || 1)) }))} className="rounded-lg" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Forma de pagamento</Label>
                <Select value={form.payment_method} onValueChange={(v) => setForm((p) => ({ ...p, payment_method: v }))}>
                  <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">Número de parcelas (opcional)</Label>
              <Input
                type="number"
                min={Math.max(1, editing?.active ? editing.paidInstallments + 1 : editing?.paidInstallments || 1)}
                value={form.total_installments ?? ""}
                onChange={(e) => setForm((p) => ({
                  ...p,
                  total_installments: e.target.value ? Math.max(1, Number(e.target.value)) : null,
                }))}
                placeholder="Deixe vazio para recorrência sem prazo"
                className="rounded-lg"
              />
              <p className="text-[11px] text-muted-foreground">
                Cada pagamento libera a parcela do próximo mês até concluir.
              </p>
            </div>
            <Button onClick={saveTpl} className="rounded-lg h-10 mt-1">{editing ? "Salvar" : "Cadastrar"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Launch confirm modal */}
      <Dialog open={!!launchTarget} onOpenChange={(o) => !o && setLaunchTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="font-display text-lg">Pagar despesa do mês</DialogTitle></DialogHeader>
          {launchTarget && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                <strong>{launchTarget.description}</strong> · {launchTarget.category}<br />
                Confirme o valor pago em {monthLabelShort}
                {launchTarget.totalInstallments ? ` na parcela ${launchTarget.paidInstallments + 1}/${launchTarget.totalInstallments}.` : "."}
              </p>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">Valor</Label>
                <CurrencyInput value={launchAmount} onChange={setLaunchAmount} placeholder="R$ 0,00" />
              </div>
              <Button onClick={doLaunch} className="w-full rounded-lg h-10">Confirmar pagamento</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir despesa fixa?</AlertDialogTitle>
            <AlertDialogDescription>O modelo "{deleteTarget?.description}" será removido. Lançamentos já feitos não são afetados.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={async () => {
              if (!deleteTarget) return;
              try { await deleteRecurringExpense(deleteTarget.id); toast.success("Removida"); setDeleteTarget(null); await load(); }
              catch (e: any) { toast.error(getSafeErrorMessage(e)); }
            }}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
