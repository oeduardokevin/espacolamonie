import { useMemo } from "react";
import { motion } from "framer-motion";
import { CalendarDays, CheckCircle2, Clock, AlertTriangle, Banknote, TrendingDown } from "lucide-react";
import type { FinancialData } from "./types";

const BRL = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmt = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

const cardContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.05 } },
};
const cardItem = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 380, damping: 28 } },
};

export default function FinancialReceivables({ data }: { data: FinancialData }) {
  const today = new Date().toISOString().slice(0, 10);

  const receivables = useMemo(() => {
    return data.activeContracts
      .filter((c) => {
        return data.isAllPeriod || (c.eventDate >= data.periodStartISO && c.eventDate <= data.periodEndISO);
      })
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
      .map((c) => {
        const paidAmount = c.totalValue - c.remainingValue;
        const paidPct = c.totalValue > 0 ? (paidAmount / c.totalValue) * 100 : 0;
        const depositPaid = c.paymentStatus === "deposit_paid" || c.paymentStatus === "paid_full";
        const fullyPaid = c.paymentStatus === "paid_full";
        const isOverdue = !fullyPaid && c.eventDate < today;
        const daysUntil = Math.ceil(
          (new Date(c.eventDate + "T12:00:00").getTime() - Date.now()) / 864e5
        );
        return {
          ...c,
          clientName: data.contractClientMap[c.clientId] || "—",
          paidAmount,
          paidPct,
          depositPaid,
          fullyPaid,
          isOverdue,
          daysUntil,
        };
      });
  }, [data.activeContracts, data.contractClientMap, data.isAllPeriod, data.periodStartISO, data.periodEndISO, today]);

  const totalPendente = useMemo(
    () => receivables.filter((r) => !r.fullyPaid).reduce((s, r) => s + r.remainingValue, 0),
    [receivables]
  );

  const sinaisPendentes = useMemo(
    () =>
      receivables
        .filter((r) => !r.depositPaid)
        .reduce((s, r) => s + r.depositValue, 0),
    [receivables]
  );

  const saldoFinalPendente = useMemo(
    () =>
      receivables
        .filter((r) => r.depositPaid && !r.fullyPaid)
        .reduce((s, r) => s + r.remainingValue, 0),
    [receivables]
  );

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <motion.div
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        initial="hidden"
        animate="show"
        variants={cardContainer}
      >
        {[
          {
            label: "Total a Receber",
            value: BRL(totalPendente),
            icon: Banknote,
            color: "var(--fc-primary)",
            bg: "var(--fc-primary-lt)",
          },
          {
            label: "Sinais Pendentes",
            value: BRL(sinaisPendentes),
            sublabel: "contratos sem sinal",
            icon: Clock,
            color: "#D97706",
            bg: "#FFFAEB",
          },
          {
            label: "Saldo Final Pendente",
            value: BRL(saldoFinalPendente),
            sublabel: "sinal pago, falta o restante",
            icon: TrendingDown,
            color: "#16A34A",
            bg: "#ECFDF3",
          },
        ].map((kpi) => (
          <motion.div
            key={kpi.label}
            variants={cardItem}
            className="rounded-2xl p-5 border"
            style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "var(--fc-text-400)" }}>
                  {kpi.label}
                </p>
                <p className="text-2xl font-extrabold mt-1 tracking-tight" style={{ color: "var(--fc-text-900)" }}>
                  {kpi.value}
                </p>
                {kpi.sublabel && (
                  <p className="text-xs mt-0.5" style={{ color: "var(--fc-text-400)" }}>{kpi.sublabel}</p>
                )}
              </div>
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: kpi.bg, color: kpi.color }}
              >
                <kpi.icon size={18} />
              </span>
            </div>
          </motion.div>
        ))}
      </motion.div>

      {/* Timeline */}
      <div className="rounded-2xl border overflow-hidden" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
        <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: "var(--fc-border)" }}>
          <div>
            <h3 className="text-sm font-bold" style={{ color: "var(--fc-text-900)" }}>
              Calendário de Recebimentos
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--fc-text-400)" }}>
              {data.periodLabel} · {receivables.length} evento{receivables.length !== 1 ? "s" : ""}
            </p>
          </div>
        </div>

        {receivables.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <CalendarDays size={36} style={{ color: "var(--fc-text-200)" }} />
            <p className="text-sm font-semibold" style={{ color: "var(--fc-text-400)" }}>
              Nenhum evento no período selecionado
            </p>
          </div>
        ) : (
          <motion.div initial="hidden" animate="show" variants={cardContainer}>
            {receivables.map((r, i) => (
              <motion.div
                key={r.id}
                variants={cardItem}
                className="px-5 py-4 border-b last:border-0"
                style={{ borderColor: "var(--fc-border)" }}
              >
                <div className="flex items-start gap-4">
                  {/* Date badge */}
                  <div
                    className="shrink-0 flex flex-col items-center justify-center w-12 h-12 rounded-xl text-center"
                    style={{
                      background: r.isOverdue ? "#FEE2E2" : r.daysUntil <= 7 ? "#FEF3C7" : "var(--fc-primary-lt)",
                      color: r.isOverdue ? "#DC2626" : r.daysUntil <= 7 ? "#B45309" : "var(--fc-primary)",
                    }}
                  >
                    <span className="text-[10px] font-bold uppercase leading-none">
                      {new Date(r.eventDate + "T12:00:00").toLocaleDateString("pt-BR", { month: "short" })}
                    </span>
                    <span className="text-lg font-extrabold leading-tight">
                      {new Date(r.eventDate + "T12:00:00").getDate()}
                    </span>
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold truncate" style={{ color: "var(--fc-text-900)" }}>
                        {r.clientName}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-semibold" style={{ background: "var(--fc-bg)", color: "var(--fc-text-500)" }}>
                        {r.eventType}
                      </span>
                      {r.isOverdue ? (
                        <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-red-100 text-red-700 flex items-center gap-1">
                          <AlertTriangle size={10} /> Atrasado {Math.abs(r.daysUntil)}d
                        </span>
                      ) : r.daysUntil <= 7 && (
                        <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-700 flex items-center gap-1">
                          <AlertTriangle size={10} /> {r.daysUntil}d
                        </span>
                      )}
                    </div>

                    {/* Progress bar */}
                    <div className="mt-2 mb-1.5">
                      <div className="flex justify-between text-[11px] mb-1" style={{ color: "var(--fc-text-400)" }}>
                        <span>Pago: {BRL(r.paidAmount)}</span>
                        <span>Total: {BRL(r.totalValue)}</span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--fc-bg)" }}>
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${Math.min(100, r.paidPct)}%`,
                            background: r.fullyPaid ? "#16A34A" : r.depositPaid ? "var(--fc-primary)" : "#F59E0B",
                          }}
                        />
                      </div>
                    </div>

                    {/* Status badges */}
                    <div className="flex items-center gap-2 flex-wrap mt-1.5">
                      {r.fullyPaid ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: "#ECFDF3", color: "#16A34A" }}>
                          <CheckCircle2 size={10} /> Quitado
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                            style={{
                              background: r.depositPaid ? "#ECFDF3" : "#FFFAEB",
                              color: r.depositPaid ? "#16A34A" : "#B45309",
                            }}>
                            {r.depositPaid ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                            Sinal: {r.depositPaid ? "pago" : BRL(r.depositValue)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                            style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}>
                            Saldo: {BRL(r.remainingValue)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        )}
      </div>
    </div>
  );
}
