import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2, CalendarClock, FileSignature, MessageCircle, ArrowRight, Sun, Loader2,
  Plus, Bell, Trash2, Check, X,
} from "lucide-react";
import { getContracts, getClients } from "@/data/store";
import { getVisits } from "@/data/visitStore";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { waLink } from "@/lib/contact";
import { parseLocalDate, formatDateBR } from "@/lib/dateUtils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Contract } from "@/types";
import { getAuthUser } from "@/lib/authUser";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pad = (n: number) => String(n).padStart(2, "0");
const todayISO = () => { const n = new Date(); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; };
const tomorrowISO = () => { const n = new Date(); n.setDate(n.getDate() + 1); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; };
const hhmm = (t?: string) => (t ? t.slice(0, 5) : "");

type CItem = Contract & { clientName: string; clientPhone: string };
type Reminder = { id: string; title: string; due_at: string; done: boolean };

function dueLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `Hoje ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `Amanhã ${time}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${time}`;
}

export default function Today() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [visits, setVisits] = useState<any[]>([]);
  const [contracts, setContracts] = useState<CItem[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);

  // formulário de lembrete
  const [showForm, setShowForm] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rDate, setRDate] = useState(tomorrowISO());
  const [rTime, setRTime] = useState("09:00");
  const [rSaving, setRSaving] = useState(false);

  const loadReminders = async () => {
    const { data } = await (supabase.from("reminders" as any) as any)
      .select("id, title, due_at, done").eq("done", false).order("due_at", { ascending: true });
    setReminders((data as Reminder[]) || []);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [allContracts, clients, allVisits] = await Promise.all([getContracts(), getClients(), getVisits()]);
        if (cancelled) return;
        const cmap = Object.fromEntries(clients.map((c: any) => [c.id, c]));
        setContracts(allContracts
          .filter((c) => c.status !== "cancelled" && c.status !== "expired")
          .map((c) => ({ ...c, clientName: cmap[c.clientId]?.name || "—", clientPhone: cmap[c.clientId]?.phone || "" })));
        setVisits(allVisits);
        await loadReminders();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const t = todayISO();
  const in7 = useMemo(() => { const d = new Date(); d.setDate(d.getDate() + 7); return d; }, []);

  const visitsToConfirm = useMemo(() =>
    visits
      .filter((v) => v.visitDate === t && !["Confirmada", "Cancelada", "Convertida em contrato"].includes(v.status))
      .sort((a, b) => (a.visitTime || "").localeCompare(b.visitTime || "")),
    [visits, t]);

  const paymentsDue = useMemo(() =>
    contracts
      .filter((c) => {
        if (c.paymentStatus === "paid_full") return false;
        const ev = parseLocalDate(c.eventDate);
        const soon = ev >= new Date(new Date().setHours(0, 0, 0, 0)) && ev <= in7;
        const lateChoice = c.paymentChoice === "pagar_depois" && c.paymentDueDate && c.paymentDueDate <= t;
        return soon || lateChoice;
      })
      .sort((a, b) => parseLocalDate(a.eventDate).getTime() - parseLocalDate(b.eventDate).getTime()),
    [contracts, in7, t]);

  const toSign = useMemo(() =>
    contracts.filter((c) => c.status === "awaiting_documents" || c.status === "awaiting_signature"),
    [contracts]);

  const totalTasks = visitsToConfirm.length + paymentsDue.length + toSign.length + reminders.length;

  const confirmVisitMsg = (v: any) =>
    `Olá ${v.clientName}! Sua visita ao Espaço Lamoniê está agendada para hoje, ${formatDateBR(v.visitDate)} às ${hhmm(v.visitTime)}. Podemos confirmar sua presença?`;
  const chargeMsg = (c: CItem) =>
    `Olá ${c.clientName}! Passando para lembrar do pagamento do seu evento no Espaço Lamoniê em ${formatDateBR(c.eventDate)}. Valor em aberto: ${fmt(c.remainingValue)}. Qualquer dúvida, estou à disposição!`;

  const saveReminder = async () => {
    if (!rTitle.trim()) { toast.error("Descreva o lembrete"); return; }
    if (!rDate || !rTime) { toast.error("Informe data e hora"); return; }
    const due = new Date(`${rDate}T${rTime}:00`);
    if (isNaN(due.getTime())) { toast.error("Data/hora inválida"); return; }
    setRSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      const { error } = await (supabase.from("reminders" as any) as any).insert({
        user_id: user?.id, title: rTitle.trim(), due_at: due.toISOString(),
      });
      if (error) throw error;
      toast.success(due <= new Date() ? "Lembrete salvo (a hora já passou — vou te avisar no próximo ciclo)" : `Lembrete salvo para ${dueLabel(due.toISOString())}`);
      setRTitle(""); setRTime("09:00"); setRDate(tomorrowISO()); setShowForm(false);
      await loadReminders();
    } catch {
      toast.error("Erro ao salvar lembrete");
    } finally {
      setRSaving(false);
    }
  };

  const completeReminder = async (id: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
    await (supabase.from("reminders" as any) as any).update({ done: true }).eq("id", id);
  };
  const deleteReminder = async (id: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
    await (supabase.from("reminders" as any) as any).delete().eq("id", id);
  };

  const crmTasks = visitsToConfirm.length + paymentsDue.length + toSign.length;

  return (
    <div className="animate-fade-in space-y-6">
      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-[26px] p-6 sm:p-7"
        style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 55%, #35896a 100%)", boxShadow: "0 14px 38px rgba(20,60,44,0.28)" }}
      >
        <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} />
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] mb-1.5" style={{ color: "rgba(255,255,255,0.72)" }}>
              {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="text-[26px] sm:text-[30px] font-black tracking-tight leading-none" style={{ color: "#fff", letterSpacing: "-0.03em" }}>Hoje</h1>
            <p className="text-[13px] mt-2 font-medium" style={{ color: "rgba(255,255,255,0.85)" }}>
              {loading ? "Carregando tarefas…" : totalTasks === 0 ? "Tudo em dia por aqui 🎉" : `${totalTasks} pendência${totalTasks !== 1 ? "s" : ""} para você`}
            </p>
          </div>
          <div className="shrink-0 w-14 h-14 rounded-2xl grid place-items-center" style={{ background: "rgba(255,255,255,0.16)" }}>
            <Sun size={26} color="#fff" />
          </div>
        </div>
      </motion.div>

      {/* ── Meus lembretes ── */}
      <div className="rounded-[22px] border overflow-hidden" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
        <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--fc-border)" }}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}>
            <Bell size={16} />
          </span>
          <h2 className="text-[14px] font-bold flex-1" style={{ color: "var(--fc-text-900)" }}>Meus lembretes</h2>
          <button
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-1.5 text-[12px] font-bold px-3 h-9 rounded-full transition-transform active:scale-95"
            style={{ background: showForm ? "var(--fc-bg)" : "var(--fc-primary)", color: showForm ? "var(--fc-text-700)" : "#fff", border: showForm ? "1px solid var(--fc-border)" : "none" }}
          >
            {showForm ? <><X size={14} /> Fechar</> : <><Plus size={14} /> Novo</>}
          </button>
        </div>

        {showForm && (
          <div className="p-4 sm:p-5 space-y-3" style={{ borderBottom: "1px solid var(--fc-border)", background: "var(--fc-bg)" }}>
            <Input value={rTitle} onChange={(e) => setRTitle(e.target.value)} placeholder="Ex: Fazer orçamento de buffet para a Ana" className="rounded-xl h-11 bg-white" />
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-[11px] font-semibold" style={{ color: "var(--fc-text-500)" }}>Dia</label>
                <Input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} className="rounded-xl h-11 bg-white" />
              </div>
              <div className="w-28">
                <label className="text-[11px] font-semibold" style={{ color: "var(--fc-text-500)" }}>Hora</label>
                <Input type="time" value={rTime} onChange={(e) => setRTime(e.target.value)} className="rounded-xl h-11 bg-white" />
              </div>
            </div>
            <Button onClick={saveReminder} disabled={rSaving} className="w-full rounded-xl h-11 gap-2 font-semibold">
              {rSaving ? <Loader2 size={16} className="animate-spin" /> : <Bell size={16} />} Criar lembrete
            </Button>
            <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>Você receberá uma notificação no celular na data e hora marcadas.</p>
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="animate-spin" size={18} style={{ color: "var(--fc-text-400)" }} /></div>
        ) : reminders.length === 0 ? (
          <p className="px-5 py-6 text-center text-[13px]" style={{ color: "var(--fc-text-400)" }}>Nenhum lembrete. Crie um para não esquecer suas pendências.</p>
        ) : (
          <div className="divide-y" style={{ borderColor: "var(--fc-border)" }}>
            {reminders.map((r) => {
              const overdue = new Date(r.due_at) < new Date();
              return (
                <div key={r.id} className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                  <button onClick={() => completeReminder(r.id)} title="Concluir" className="h-8 w-8 shrink-0 grid place-items-center rounded-full border-2 transition-colors" style={{ borderColor: "var(--fc-border)", color: "var(--fc-green)" }}>
                    <Check size={15} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{r.title}</p>
                    <p className="text-[11px] font-semibold" style={{ color: overdue ? "var(--fc-pink)" : "var(--fc-text-500)" }}>
                      {overdue ? "⏰ atrasado · " : ""}{dueLabel(r.due_at)}
                    </p>
                  </div>
                  <button onClick={() => deleteReminder(r.id)} title="Excluir" className="h-8 w-8 shrink-0 grid place-items-center rounded-lg" style={{ background: "var(--fc-bg)", color: "var(--fc-text-400)" }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Tarefas do CRM ── */}
      {loading ? null : crmTasks === 0 ? (
        <div className="rounded-[22px] border p-8 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <CheckCircle2 size={34} className="mx-auto mb-2" style={{ color: "var(--fc-green)" }} />
          <p className="font-semibold text-sm" style={{ color: "var(--fc-text-900)" }}>Nenhuma tarefa do CRM hoje</p>
          <p className="text-xs mt-1" style={{ color: "var(--fc-text-500)" }}>Sem visitas para confirmar, pagamentos vencendo ou contratos a gerar.</p>
        </div>
      ) : (
        <>
          <Section title="Confirmar visitas de hoje" count={visitsToConfirm.length} icon={CalendarClock} color="#2563eb" bg="#eff6ff">
            {visitsToConfirm.map((v) => (
              <Row key={v.id} title={v.clientName} sub={`Visita às ${hhmm(v.visitTime)} · ${v.status}`}>
                <ActionBtn kind="wa" onClick={() => window.open(waLink(v.clientPhone, confirmVisitMsg(v)), "_blank", "noopener,noreferrer")}>Confirmar</ActionBtn>
                <ActionBtn kind="ghost" onClick={() => navigate(`/admin/visits?highlight=${v.id}`)}>Abrir</ActionBtn>
              </Row>
            ))}
          </Section>

          <Section title="Pagamentos vencendo" count={paymentsDue.length} icon={CalendarClock} color="#b45309" bg="#fffaeb">
            {paymentsDue.map((c) => (
              <Row key={c.id} title={c.clientName} sub={`${c.eventType} · ${formatDateBR(c.eventDate)} · falta ${fmt(c.remainingValue)}`}>
                <ActionBtn kind="wa" onClick={() => window.open(waLink(c.clientPhone, chargeMsg(c)), "_blank", "noopener,noreferrer")}>Cobrar</ActionBtn>
                <ActionBtn kind="ghost" onClick={() => navigate(`/admin/financial`)}>Financeiro</ActionBtn>
              </Row>
            ))}
          </Section>

          <Section title="Contratos a gerar / assinar" count={toSign.length} icon={FileSignature} color="#7c3aed" bg="#f5f3ff">
            {toSign.map((c) => (
              <Row key={c.id} title={c.clientName} sub={`${c.eventType} · ${formatDateBR(c.eventDate)} · ${c.status === "awaiting_signature" ? "aguardando assinatura" : "aguardando documentos"}`}>
                <ActionBtn kind="solid" onClick={() => navigate(`/admin/contracts?highlight=${c.id}`)}>Abrir contrato</ActionBtn>
              </Row>
            ))}
          </Section>
        </>
      )}
    </div>
  );
}

function Section({ title, count, icon: Icon, color, bg, children }: {
  title: string; count: number; icon: any; color: string; bg: string; children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div className="rounded-[22px] border overflow-hidden" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
      <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--fc-border)" }}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: bg, color }}>
          <Icon size={16} />
        </span>
        <h2 className="text-[14px] font-bold flex-1" style={{ color: "var(--fc-text-900)" }}>{title}</h2>
        <span className="text-[12px] font-bold px-2.5 py-1 rounded-full" style={{ background: bg, color }}>{count}</span>
      </div>
      <div className="divide-y" style={{ borderColor: "var(--fc-border)" }}>{children}</div>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{title}</p>
        <p className="text-[11px] truncate" style={{ color: "var(--fc-text-500)" }}>{sub}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">{children}</div>
    </div>
  );
}

function ActionBtn({ kind, onClick, children }: { kind: "wa" | "solid" | "ghost"; onClick: () => void; children: React.ReactNode }) {
  const styles: Record<string, React.CSSProperties> = {
    wa: { background: "#25D366", color: "#fff" },
    solid: { background: "var(--fc-primary)", color: "#fff" },
    ghost: { background: "var(--fc-bg)", color: "var(--fc-text-700)", border: "1px solid var(--fc-border)" },
  };
  return (
    <button
      type="button" onClick={onClick}
      className="inline-flex items-center gap-1.5 text-[12px] font-bold px-3 h-9 rounded-full transition-transform active:scale-95 whitespace-nowrap"
      style={styles[kind]}
    >
      {kind === "wa" && <MessageCircle size={14} />}
      {children}
      {kind === "solid" && <ArrowRight size={13} />}
    </button>
  );
}
