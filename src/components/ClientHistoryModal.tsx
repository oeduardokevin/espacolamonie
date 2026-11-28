import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { FileText, ClipboardCheck, DollarSign, CalendarDays, Phone, X, MessageCircle } from "lucide-react";
import { getContracts, getPayments } from "@/data/store";
import { getVisits } from "@/data/visitStore";
import { formatDateBR } from "@/lib/dateUtils";
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUS_COLORS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_COLORS } from "@/types";
import type { Client, Contract } from "@/types";
import { initials, colorFromString, waLink } from "@/lib/contact";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function ClientHistoryModal({ client, onClose }: { client: Client; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [totalPaid, setTotalPaid] = useState(0);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [allContracts, allVisits, allPayments] = await Promise.all([
          getContracts(),
          getVisits(),
          getPayments(),
        ]);
        const cts = allContracts.filter((c) => c.clientId === client.id);
        setContracts(cts);
        setVisits(allVisits.filter((v: any) => v.clientId === client.id));
        const ctIds = new Set(cts.map((c) => c.id));
        setTotalPaid(allPayments.filter((p) => ctIds.has(p.contractId)).reduce((s, p) => s + p.amount, 0));
      } catch {} finally { setLoading(false); }
    })();
  }, [client.id]);

  const activeCts = contracts.filter((c) => c.status !== "cancelled");
  const totalContracted = activeCts.reduce((s, c) => s + c.totalValue, 0);

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent hideClose className="max-w-2xl p-0 overflow-hidden">
        <DialogTitle className="sr-only">Histórico de {client.name}</DialogTitle>
        {/* Hero */}
        <div className="relative overflow-hidden p-5" style={{ background: `linear-gradient(135deg, ${colorFromString(client.name)} 0%, ${colorFromString(client.name + "x")} 100%)` }}>
          <div className="absolute -right-12 -top-12 w-44 h-44 rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} />
          <div className="relative flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold text-white" style={{ background: "rgba(255,255,255,0.22)" }}>
              {initials(client.name)}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-bold truncate text-white">{client.name}</h2>
              {client.phone && (
                <a href={`tel:${client.phone.replace(/\D/g, "")}`} className="text-sm text-white/80 flex items-center gap-1.5"><Phone size={13} /> {client.phone}</a>
              )}
            </div>
            {client.phone && (
              <a href={waLink(client.phone)} target="_blank" rel="noopener noreferrer" className="flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ background: "rgba(255,255,255,0.2)" }} title="WhatsApp">
                <MessageCircle size={16} />
              </a>
            )}
            <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl text-white/85 hover:bg-white/15" aria-label="Fechar"><X size={18} /></button>
          </div>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-5">
          {/* Summary */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Contratos", value: String(activeCts.length), icon: FileText, color: "var(--fc-primary)", bg: "var(--fc-primary-lt)" },
              { label: "Total contratado", value: brl(totalContracted), icon: DollarSign, color: "#16a34a", bg: "#f0fdf4" },
              { label: "Total pago", value: brl(totalPaid), icon: DollarSign, color: "#2563eb", bg: "#eff6ff" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border p-3" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg mb-2" style={{ background: s.bg, color: s.color }}><s.icon size={13} /></span>
                <p className="text-[10px] uppercase font-semibold tracking-wider truncate" style={{ color: "var(--fc-text-400)" }}>{s.label}</p>
                <p className="text-sm font-bold tabular-nums truncate" style={{ color: "var(--fc-text-900)" }}>{s.value}</p>
              </div>
            ))}
          </div>

          {loading ? (
            <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
          ) : (
            <>
              {/* Contracts */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest mb-2 flex items-center gap-1.5" style={{ color: "var(--fc-text-400)" }}><FileText size={12} /> Contratos</p>
                {contracts.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-3">Nenhum contrato.</p>
                ) : (
                  <div className="space-y-2">
                    {contracts.map((c) => (
                      <div key={c.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold truncate">{c.eventType}</p>
                          <p className="text-xs text-muted-foreground flex items-center gap-1"><CalendarDays size={11} /> {formatDateBR(c.eventDate)}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold tabular-nums">{brl(c.totalValue)}</p>
                          <div className="flex gap-1 justify-end mt-0.5">
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full border ${CONTRACT_STATUS_COLORS[c.status]}`}>{CONTRACT_STATUS_LABELS[c.status]}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full border ${PAYMENT_STATUS_COLORS[c.paymentStatus]}`}>{PAYMENT_STATUS_LABELS[c.paymentStatus]}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Visits */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest mb-2 flex items-center gap-1.5" style={{ color: "var(--fc-text-400)" }}><ClipboardCheck size={12} /> Visitas</p>
                {visits.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-3">Nenhuma visita.</p>
                ) : (
                  <div className="space-y-2">
                    {visits.map((v) => (
                      <div key={v.id} className="flex items-center justify-between rounded-xl border border-border p-3">
                        <p className="text-sm font-medium flex items-center gap-1.5"><CalendarDays size={12} className="text-muted-foreground" /> {formatDateBR(v.visitDate)} · {v.visitTime?.slice(0, 5)}</p>
                        <span className="text-[11px] font-semibold text-muted-foreground">{v.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
