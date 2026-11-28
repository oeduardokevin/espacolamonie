import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, ExternalLink, Droplets, Search, CalendarDays, Eye, Trash2, Link2, DollarSign, CalendarCheck, Activity, MessageCircle, Clock } from "lucide-react";
import { initials, colorFromString, waLink } from "@/lib/contact";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getContracts, getClients, deleteContract } from "@/data/store";
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUS_COLORS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_COLORS } from "@/types";
import type { Contract, Client } from "@/types";
import { formatDateBR } from "@/lib/dateUtils";
import ContractDetailModal from "@/components/ContractDetailModal";
import ShareLinkCard from "@/components/ShareLinkCard";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export default function DayUse() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Contract | null>(null);

  const publicLink = `${window.location.origin}/day-use/agendar`;

  const load = async () => {
    const [cs, cls] = await Promise.all([getContracts(), getClients()]);
    // Filter only day-use contracts
    setContracts(cs.filter((c: any) => (c as any).isDayUse || (c as any).is_day_use));
    setClients(cls);
  };

  useEffect(() => {
    // Custom query to ensure we get is_day_use flag (since getContracts maps via Contract type)
    (async () => {
      const { data } = await supabase.from("contracts").select("*").eq("is_day_use", true).order("created_at", { ascending: false });
      const ids = new Set((data || []).map((c: any) => c.id));
      const all = await getContracts();
      setContracts(all.filter(c => ids.has(c.id)));
      setClients(await getClients());
    })();
  }, []);

  const filtered = contracts.filter(c => {
    if (!search.trim()) return true;
    const client = clients.find(cl => cl.id === c.clientId);
    const q = search.toLowerCase();
    return (client?.name || "").toLowerCase().includes(q) || (client?.phone || "").includes(q);
  });

  const copyLink = () => { navigator.clipboard.writeText(publicLink); toast.success("Link copiado!"); };

  const _now = new Date();
  const _todayStr = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, "0")}-${String(_now.getDate()).padStart(2, "0")}`;
  const inMonth = (iso: string) => { const d = new Date(iso + "T12:00:00"); return d.getMonth() === _now.getMonth() && d.getFullYear() === _now.getFullYear(); };
  const reservasHoje = contracts.filter(c => c.eventDate === _todayStr).length;
  const reservasMes = contracts.filter(c => inMonth(c.eventDate)).length;
  const ativas = contracts.filter(c => c.status !== "cancelled" && c.status !== "expired").length;
  const receitaMes = contracts.filter(c => inMonth(c.eventDate) && c.status !== "cancelled").reduce((s, c) => s + c.totalValue, 0);
  const dayUseStats = [
    { label: "Hoje", value: String(reservasHoje), icon: CalendarCheck, color: "var(--fc-primary)", bg: "var(--fc-primary-lt)" },
    { label: "Este mês", value: String(reservasMes), icon: CalendarDays, color: "#2563eb", bg: "#eff6ff" },
    { label: "Ativas", value: String(ativas), icon: Activity, color: "#16a34a", bg: "#f0fdf4" },
    { label: "Receita do mês", value: `R$ ${receitaMes.toLocaleString("pt-BR")}`, icon: DollarSign, color: "#d97706", bg: "#fffaeb" },
  ];

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteContract(deleteTarget.id);
      toast.success("Reserva excluída");
      setDeleteTarget(null);
      // reload
      const { data } = await supabase.from("contracts").select("*").eq("is_day_use", true).order("created_at", { ascending: false });
      const ids = new Set((data || []).map((c: any) => c.id));
      const all = await getContracts();
      setContracts(all.filter(c => ids.has(c.id)));
    } catch (e: any) { toast.error(e.message); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Droplets className="h-6 w-6 text-primary" /> Day Use</h1>
          <p className="text-sm text-muted-foreground">Gerencie as reservas de Day Use e o link público de agendamento.</p>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {dayUseStats.map((s) => (
          <div key={s.label} className="rounded-2xl border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: "var(--fc-text-400)" }}>{s.label}</span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl" style={{ background: s.bg, color: s.color }}>
                <s.icon size={15} />
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-extrabold tracking-tight tabular-nums" style={{ color: "var(--fc-text-900)" }}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Link público de agendamento */}
      <ShareLinkCard
        url={publicLink}
        title="Link público de agendamento de Day Use"
        waText={`Agende seu Day Use no Espaço Lamoniê: ${publicLink}`}
      />

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por cliente ou telefone..." className="pl-9" />
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">
          <Droplets className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p>Nenhuma reserva de Day Use ainda.</p>
          <p className="text-xs mt-1">Compartilhe o link público para começar a receber reservas.</p>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map(c => {
            const client = clients.find(cl => cl.id === c.clientId);
            return (
              <Card key={c.id} className="p-4 hover:shadow-md transition-shadow">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                  <div className="min-w-0 flex-1 flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: colorFromString(client?.name || "Cliente") }}>
                      {initials(client?.name || "Cliente")}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <p className="font-semibold truncate">{client?.name || "Cliente"}</p>
                        <Badge className={CONTRACT_STATUS_COLORS[c.status]}>{CONTRACT_STATUS_LABELS[c.status]}</Badge>
                        <Badge className={PAYMENT_STATUS_COLORS[c.paymentStatus]}>{PAYMENT_STATUS_LABELS[c.paymentStatus]}</Badge>
                      </div>
                      <div className="text-sm text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
                        <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDateBR(c.eventDate)}</span>
                        <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {c.eventTime}</span>
                        <span className="font-semibold text-foreground">R$ {c.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                      </div>
                      {c.totalValue > 0 && c.status !== "cancelled" && (() => {
                        const paid = Math.max(0, c.totalValue - c.remainingValue);
                        const pct = Math.min(100, Math.round((paid / c.totalValue) * 100));
                        const done = c.paymentStatus === "paid_full";
                        return (
                          <div className="mt-2 max-w-xs">
                            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--fc-bg)" }}>
                              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: done ? "#16A34A" : pct > 0 ? "var(--fc-primary)" : "#F59E0B" }} />
                            </div>
                            <p className="text-[10px] mt-1" style={{ color: "var(--fc-text-400)" }}>{pct}% pago</p>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {client?.phone && (
                      <Button asChild variant="ghost" size="sm" className="text-emerald-600 hover:text-emerald-600 hover:bg-emerald-50">
                        <a href={waLink(client.phone)} target="_blank" rel="noopener noreferrer" title="WhatsApp"><MessageCircle className="h-4 w-4" /></a>
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => setDetailId(c.id)}><Eye className="h-4 w-4 mr-1" /> Detalhes</Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(c)} className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {detailId && (
        <ContractDetailModal
          contractId={detailId}
          onClose={() => setDetailId(null)}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir reserva?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground">Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
