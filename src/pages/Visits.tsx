import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { capVariants } from "@/lib/listMotion";
import { motion } from "framer-motion";

const cardContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.055, delayChildren: 0.04 } },
};
const cardItem = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 400, damping: 17 } },
};
import { useSearchParams } from "react-router-dom";
import ShareLinkCard from "@/components/ShareLinkCard";
import { initials, colorFromString, waLink } from "@/lib/contact";
import { Plus, Search, Phone, CalendarDays, Clock, Filter, Eye, Check, RotateCcw, X as XIcon, AlertTriangle, Pencil, Users, Megaphone, TrendingUp, Link2, ExternalLink, MessageCircle, DollarSign, Copy, Trash2, UserPlus, LinkIcon } from "lucide-react";
import { AttributionBadge } from "@/components/AttributionBadge";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { getVisits, addVisit, updateVisit, deleteVisit, type Visit, type LeadSource, LEAD_SOURCE_OPTIONS } from "@/data/visitStore";
import { syncVisitToGoogle, deleteVisitGoogleEvent } from "@/lib/visitGoogleSync";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase } from "@/integrations/supabase/client";
import { CurrencyInput } from "@/components/CurrencyInput";
import { NumericInput } from "@/components/NumericInput";

const EVENT_TYPES_OPTIONS = [
  "Aniversário 15 anos", "Aniversário Adulto", "Aniversário Infantil", "Casamento",
  "Chá de bebê", "Chá de fraldas", "Chá de panela", "Chá de revelação",
  "Confraternização", "Recepção de casamento",
];

const NOTIFICATION_PHONE = "5531998595155";

type VisitStatus = "Agendada" | "Confirmada" | "Remarcada" | "Cancelada" | "Convertida em contrato";

const VISIT_STATUS_COLORS: Record<VisitStatus, string> = {
  Agendada: "bg-primary/15 text-primary border-primary/30",
  Confirmada: "bg-success/15 text-success border-success/30",
  Remarcada: "bg-warning/15 text-warning border-warning/30",
  Cancelada: "bg-danger/15 text-danger border-danger/30",
  "Convertida em contrato": "bg-violet-500/15 text-violet-600 border-violet-500/30",
};

const VISIT_STATUS_BG: Record<VisitStatus, string> = {
  Agendada: "border-l-primary",
  Confirmada: "border-l-success",
  Remarcada: "border-l-warning",
  Cancelada: "border-l-danger",
  "Convertida em contrato": "border-l-violet-500",
};

function phoneMask(v: string): string {
  const digits = v.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits.length ? `(${digits}` : "";
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function formatCurrency(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function Visits() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [detailVisit, setDetailVisit] = useState<Visit | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    clientName: "", clientPhone: "", visitDate: "", visitTime: "",
    interestEventDate: "", notes: "", status: "" as string, leadSource: "Orgânico" as string,
    eventTypeDesired: "", eventValue: 0, depositPercent: 0, guestCount: 0,
  });
  const isMobile = useIsMobile();

  // Confirmation WhatsApp modal
  const [confirmMsgVisit, setConfirmMsgVisit] = useState<Visit | null>(null);
  // Post-create link modal
  const [createdVisitLink, setCreatedVisitLink] = useState<{ visit: Visit; url: string } | null>(null);

  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formInterestDate, setFormInterestDate] = useState("");
  const [formVisitDate, setFormVisitDate] = useState("");
  const [formVisitTime, setFormVisitTime] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formLeadSource, setFormLeadSource] = useState<LeadSource>("Orgânico");
  const [formEventType, setFormEventType] = useState("");
  const [formEventValue, setFormEventValue] = useState(0);
  const [formDepositPercent, setFormDepositPercent] = useState(0);
  const [formGuestCount, setFormGuestCount] = useState(0);
  const [dateConflicts, setDateConflicts] = useState<{ name: string; phone: string; stage: string; type: string }[]>([]);
  
  const [contracts, setContracts] = useState<any[]>([]);

  // Client autocomplete state
  const [allClients, setAllClients] = useState<{ id: string; name: string; phone: string; email: string; notes: string; utmSource: string }[]>([]);
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const clientInputRef = useRef<HTMLDivElement>(null);
  const [deleteConfirmVisit, setDeleteConfirmVisit] = useState<Visit | null>(null);

  // Esqueleto de carregamento só na primeira vez; depois a lista é atualizada
  // em segundo plano, sem piscar nem refazer a animação de entrada.
  const loadedOnceRef = useRef(false);
  const loadVisits = useCallback(async () => {
    if (!loadedOnceRef.current) setLoading(true);
    try {
      const [visitsData, contractsRes, clientsRes] = await Promise.all([
        getVisits(),
        supabase.from("contracts").select("id, visit_id, client_id, status").neq("status", "cancelled"),
        supabase.from("clients").select("id, name, phone, email, notes, utm_source"),
      ]);
      setVisits(visitsData);
      setContracts(contractsRes.data || []);
      setAllClients((clientsRes.data || []).map(c => ({ id: c.id, name: c.name, phone: c.phone || "", email: c.email || "", notes: c.notes || "", utmSource: c.utm_source || "Orgânico" })));
      loadedOnceRef.current = true;
    } finally {
      setLoading(false);
    }
  }, []);

  // Google Agenda em segundo plano: a tela não espera a função do Google
  // (1–3 s). Ao terminar, recarrega a lista para pegar o google_event_id —
  // sem ele, cancelar a visita depois não apagaria o evento da agenda.
  const syncGoogleInBackground = useCallback((visitId: string, failMsg: string) => {
    syncVisitToGoogle(visitId)
      .then(() => loadVisits())
      .catch((e: any) => toast.warning(`${failMsg} ${getSafeErrorMessage(e)}`.trim()));
  }, [loadVisits]);

  useEffect(() => { loadVisits(); }, [loadVisits]);

  // Auto-open visit details when arriving via notification link (e.g. /visits?visit=ID)
  // Also support ?new=1 from QuickActions to open the create modal directly.
  useEffect(() => {
    const visitId = searchParams.get("visit");
    const wantNew = searchParams.get("new");
    if (wantNew === "1") {
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
      return;
    }
    if (!visitId || visits.length === 0) return;
    const target = visits.find((v) => v.id === visitId);
    if (target) {
      setDetailVisit(target);
      // Clean the param so the modal can be closed normally
      const next = new URLSearchParams(searchParams);
      next.delete("visit");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, visits, setSearchParams]);

  // Close suggestions when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (clientInputRef.current && !clientInputRef.current.contains(e.target as Node)) {
        setShowClientSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filteredClients = useMemo(() => {
    if (!formName.trim() || formName.trim().length < 2) return [];
    const q = formName.toLowerCase();
    return allClients.filter(c => c.name.toLowerCase().includes(q)).slice(0, 8);
  }, [formName, allClients]);

  const selectClient = (client: { id: string; name: string; phone: string; email: string; notes: string; utmSource: string }) => {
    setFormName(client.name);
    setFormPhone(client.phone ? phoneMask(client.phone) : "");
    if (client.notes && !formNotes) setFormNotes(client.notes);
    setFormLeadSource((client.utmSource || "Orgânico") as LeadSource);
    setSelectedClientId(client.id);
    setShowClientSuggestions(false);
  };

  const handleDeleteVisit = async (visit: Visit) => {
    try {
      // Check if client has other visits or contracts
      const clientId = visit.clientId;
      
      // Delete Google event first. Always call it because old/orphan events may exist
      // even when google_event_id is missing locally.
      try { await deleteVisitGoogleEvent(visit.id); } catch {}
      
      // Delete the visit
      await deleteVisit(visit.id);
      
      // Delete the associated client if it has no other contracts
      if (clientId) {
        const { data: otherContracts } = await supabase
          .from("contracts")
          .select("id")
          .eq("client_id", clientId)
          .limit(1);
        
        const { data: otherVisits } = await (supabase.from("visits" as any) as any)
          .select("id")
          .eq("client_id", clientId)
          .neq("id", visit.id)
          .limit(1);
        
        if ((!otherContracts || otherContracts.length === 0) && (!otherVisits || otherVisits.length === 0)) {
          await supabase.from("clients").delete().eq("id", clientId);
          toast.success("Visita e cliente excluídos com sucesso!");
        } else {
          toast.success("Visita excluída! Cliente mantido pois possui outros vínculos.");
        }
      } else {
        toast.success("Visita excluída com sucesso!");
      }
      
      setDetailVisit(null);
      setDeleteConfirmVisit(null);
      loadVisits();
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    }
  };

  // Check for date interest conflicts
  useEffect(() => {
    if (!formInterestDate) {
      setDateConflicts([]);
      return;
    }
    const checkConflicts = async () => {
      const conflicts: { name: string; phone: string; stage: string; type: string }[] = [];
      const { data: otherVisits } = await supabase
        .from("visits")
        .select("client_name, client_phone, status, interest_event_date")
        .eq("interest_event_date", formInterestDate)
        .neq("status", "Cancelada");
      if (otherVisits) {
        for (const v of otherVisits) {
          conflicts.push({ name: v.client_name, phone: v.client_phone, stage: v.status, type: "Visita" });
        }
      }
      const { data: leads } = await supabase
        .from("leads")
        .select("name, phone, stage, interest_date")
        .eq("interest_date", formInterestDate);
      if (leads) {
        for (const l of leads) {
          if (l.stage !== "perdido") {
            conflicts.push({ name: l.name, phone: l.phone, stage: l.stage, type: "Lead" });
          }
        }
      }
      const { data: contracts } = await supabase
        .from("contracts")
        .select("id, client_id, event_date, status")
        .eq("event_date", formInterestDate)
        .neq("status", "cancelled");
      if (contracts && contracts.length > 0) {
        const clientIds = contracts.map(c => c.client_id);
        const { data: clients } = await supabase
          .from("clients")
          .select("id, name, phone")
          .in("id", clientIds);
        const clientMap = Object.fromEntries((clients || []).map(c => [c.id, c]));
        for (const c of contracts) {
          const cl = clientMap[c.client_id];
          conflicts.push({ name: cl?.name || "—", phone: cl?.phone || "", stage: c.status, type: "Contrato" });
        }
      }
      setDateConflicts(conflicts);
    };
    checkConflicts();
  }, [formInterestDate]);

  const stats = useMemo(() => {
    const now = new Date();
    const spFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
    const today = spFormatter.format(now);
    const spDayMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(now);
    const toLocalDate = (isoStr: string) => spFormatter.format(new Date(isoStr));
    const activeVisits = visits.filter(v => v.status !== "Cancelada");
    const visitsToday = activeVisits.filter(v => v.visitDate === today).length;
    const scheduledToday = activeVisits.filter(v => toLocalDate(v.createdAt) === today).length;
    const organicCount = activeVisits.filter(v => !v.leadSource || v.leadSource === "Orgânico").length;
    const paidCount = activeVisits.filter(v => ["Tráfego Pago", "Facebook", "Instagram", "Google"].includes(v.leadSource)).length;
    const indicacaoCount = activeVisits.filter(v => v.leadSource === "Indicação").length;
    
    // Cross-reference: visits that have a linked contract via visit_id
    const contractVisitIds = new Set(contracts.filter(c => c.visit_id).map(c => c.visit_id));
    const convertedCount = visits.filter(v => 
      v.status === "Convertida em contrato" || contractVisitIds.has(v.id)
    ).length;
    
    const totalLeads = activeVisits.length;
    return { visitsToday, scheduledToday, organicCount, paidCount, indicacaoCount, convertedCount, totalLeads, spDayMonth };
  }, [visits, contracts]);

  const filtered = useMemo(() => {
    const spFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
    const today = spFormatter.format(new Date());
    let list = visits;
    const toLocalDate = (isoStr: string) => spFormatter.format(new Date(isoStr));
    const contractVisitIds = new Set(contracts.filter(c => c.visit_id).map(c => c.visit_id));
    if (filterStatus === "today") {
      list = list.filter((v) => v.visitDate === today && v.status !== "Cancelada");
    } else if (filterStatus === "scheduled_today") {
      list = list.filter((v) => toLocalDate(v.createdAt) === today && v.status !== "Cancelada");
    } else if (filterStatus === "organic") {
      list = list.filter((v) => v.leadSource === "Orgânico" && v.status !== "Cancelada");
    } else if (filterStatus === "paid_traffic") {
      list = list.filter((v) => v.leadSource === "Tráfego Pago" && v.status !== "Cancelada");
    } else if (filterStatus === "converted") {
      list = list.filter((v) => v.status === "Convertida em contrato" || contractVisitIds.has(v.id));
    } else if (filterStatus === "all") {
      list = list.filter((v) => v.status !== "Cancelada");
    } else {
      list = list.filter((v) => v.status === filterStatus);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (v) => v.clientName.toLowerCase().includes(q) || v.clientPhone.includes(q)
      );
    }
    list = [...list].sort((a, b) => {
      const dateCompare = a.visitDate.localeCompare(b.visitDate);
      if (dateCompare !== 0) return dateCompare;
      return (a.visitTime || "23:59").localeCompare(b.visitTime || "23:59");
    });
    return list;
  }, [visits, contracts, filterStatus, search]);

  const resetForm = () => {
    setFormName(""); setFormPhone(""); setFormInterestDate("");
    setFormVisitDate(""); setFormVisitTime(""); setFormNotes("");
    setFormLeadSource("Orgânico"); setFormEventType(""); setFormEventValue(0);
    setFormDepositPercent(0); setFormGuestCount(0);
    setDateConflicts([]); setSelectedClientId(null);
    setShowClientSuggestions(false);
  };

  const handleCreate = async () => {
    if (!formName.trim() || !formPhone.trim() || !formVisitDate || !formVisitTime) {
      toast.error("Preencha todos os campos obrigatórios");
      return;
    }
    setSaving(true);
    try {
      const visit = await addVisit({
        clientId: selectedClientId,
        clientName: formName.trim(),
        clientPhone: formPhone.trim(),
        interestEventDate: formInterestDate || null,
        visitDate: formVisitDate,
        visitTime: formVisitTime,
        notes: formNotes.trim(),
        leadSource: formLeadSource,
        eventTypeDesired: formEventType,
        eventValue: formEventValue,
        depositPercent: formDepositPercent,
        guestCount: formGuestCount,
      });
      // Auto-generate confirmation link (disponibilidade verificada globalmente)
      const slugBase = generateSlug(formName.trim());
      const { data: freeSlug } = await (supabase.rpc as any)("visit_free_slug", { p_base: slugBase, p_visit: visit.id });
      const finalSlug = (freeSlug as string) || `${slugBase}-${visit.id.slice(0, 6)}`;
      await updateVisit(visit.id, { confirmation_slug: finalSlug } as any);

      const url = `${window.location.origin}/visita/${finalSlug}`;
      setCreatedVisitLink({ visit: { ...visit, confirmationSlug: finalSlug }, url });

      toast.success("Visita agendada!");
      setModalOpen(false);
      resetForm();
      loadVisits();
      syncGoogleInBackground(visit.id, "Visita criada, mas não sincronizou no Google Agenda:");
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const buildWhatsAppMessage = (v: Visit) => {
    const visitDateFmt = format(new Date(v.visitDate + "T12:00:00"), "dd/MM/yyyy");
    const timeFmt = v.visitTime.slice(0, 5);
    let msg = `*Visita Confirmada!* ✅\n\n`;
    msg += `*Cliente:* ${v.clientName}\n`;
    msg += `*Data da visita:* ${visitDateFmt}\n`;
    msg += `*Horário:* ${timeFmt}\n`;
    if (v.eventTypeDesired) msg += `*Evento de interesse:* ${v.eventTypeDesired}\n`;
    if (v.interestEventDate) msg += `*Data de interesse:* ${format(new Date(v.interestEventDate + "T12:00:00"), "dd/MM/yyyy")}\n`;
    if (v.guestCount > 0) msg += `*Quantidade de pessoas:* ${v.guestCount}\n`;
    if (v.eventValue > 0) msg += `*Valor informado:* ${formatCurrency(v.eventValue)}\n`;
    if (v.depositPercent > 0) msg += `*Sinal para reserva:* ${v.depositPercent}%${v.eventValue > 0 ? ` (${formatCurrency(v.eventValue * v.depositPercent / 100)})` : ''}\n`;
    msg += `\nInformações da visita que será realizada em breve!`;
    return msg;
  };

  // Mensagem de PEDIDO de confirmação ao cliente (mesma da notificação automática).
  const buildConfirmRequestMessage = (v: Visit) => {
    const d = new Date(v.visitDate + "T12:00:00");
    const dd = format(d, "dd/MM");
    const hh = (v.visitTime || "").slice(0, 5);
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
    const same = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    const quando = same(d, today) ? "hoje" : same(d, tomorrow) ? "amanhã" : "o dia";
    return `Olá ${v.clientName}! Sua visita ao Espaço Lamoniê está agendada para ${quando}, ${dd} às ${hh}. Podemos confirmar sua presença?`;
  };

  // Mensagem em texto puro (sem emojis e sem markdown) para colar no grupo do WhatsApp
  const buildGroupMessage = (v: Visit) => {
    const visitDateFmt = format(new Date(v.visitDate + "T12:00:00"), "dd/MM/yyyy");
    const timeFmt = v.visitTime.slice(0, 5);
    const lines: string[] = [];
    lines.push("Nova visita agendada");
    lines.push("");
    lines.push(`Cliente: ${v.clientName}`);
    if (v.clientPhone) lines.push(`Telefone: ${v.clientPhone}`);
    lines.push(`Data da visita: ${visitDateFmt}`);
    lines.push(`Horario: ${timeFmt}`);
    if (v.eventTypeDesired) lines.push(`Evento de interesse: ${v.eventTypeDesired}`);
    if (v.interestEventDate) lines.push(`Data de interesse: ${format(new Date(v.interestEventDate + "T12:00:00"), "dd/MM/yyyy")}`);
    if (v.guestCount > 0) lines.push(`Quantidade de pessoas: ${v.guestCount}`);
    if (v.eventValue > 0) lines.push(`Valor informado: ${formatCurrency(v.eventValue)}`);
    if (v.depositPercent > 0) {
      const depositInfo = v.eventValue > 0
        ? `${v.depositPercent}% (${formatCurrency(v.eventValue * v.depositPercent / 100)})`
        : `${v.depositPercent}%`;
      lines.push(`Sinal para reserva: ${depositInfo}`);
    }
    if (v.notes) {
      lines.push("");
      lines.push(`Observacoes: ${v.notes}`);
    }
    return lines.join("\n");
  };

  const handleStatusChange = async (visit: Visit, newStatus: VisitStatus) => {
    try {
      if (newStatus === "Cancelada") {
        setVisits((prev) => prev.filter((v) => v.id !== visit.id));
        setDetailVisit(null);
        await updateVisit(visit.id, { status: newStatus });
        if (visit.googleEventId) {
          try {
            await deleteVisitGoogleEvent(visit.id);
            toast.success("Visita cancelada e removida da lista.");
          } catch {
            toast.warning("Visita cancelada, mas não foi possível excluir do Google Agenda.");
          }
        } else {
          toast.success("Visita cancelada e removida da lista.");
        }
        loadVisits();
      } else if (newStatus === "Confirmada") {
        await updateVisit(visit.id, { status: newStatus });
        syncGoogleInBackground(visit.id, "Status salvo, mas falhou sincronizar com o Google Agenda.");
        toast.success(`Status alterado para "Confirmada"`);
        setDetailVisit(null);
        // Show WhatsApp message modal
        const updatedVisit = { ...visit, status: "Confirmada" };
        setConfirmMsgVisit(updatedVisit);
        loadVisits();
      } else {
        await updateVisit(visit.id, { status: newStatus });
        syncGoogleInBackground(visit.id, "Status salvo, mas falhou sincronizar com o Google Agenda.");
        toast.success(`Status alterado para "${newStatus}"`);
        setDetailVisit(null);
        loadVisits();
      }
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
      loadVisits();
    }
  };

  const renderFormFields = (mobile: boolean) => {
    const inputH = mobile ? "h-12" : "h-12";
    return (
      <>
        <div ref={clientInputRef} className="relative">
          <Label>Nome do cliente *</Label>
          <Input
            value={formName}
            onChange={(e) => {
              setFormName(e.target.value);
              setSelectedClientId(null);
              setShowClientSuggestions(true);
            }}
            onFocus={() => { if (formName.trim().length >= 2) setShowClientSuggestions(true); }}
            placeholder="Digite o nome para buscar..."
            className={inputH}
            autoFocus={mobile}
            autoComplete="off"
          />
          {selectedClientId && (
            <span className="absolute right-3 top-[38px] text-xs text-success font-medium">✓ Cliente selecionado</span>
          )}
          {showClientSuggestions && filteredClients.length > 0 && !selectedClientId && (
            <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-xl shadow-lg max-h-48 overflow-y-auto">
              {filteredClients.map(c => (
                <button
                  key={c.id}
                  type="button"
                  className="w-full text-left px-3 py-2.5 hover:bg-accent/50 transition-colors flex items-center gap-3 border-b border-border/50 last:border-0"
                  onClick={() => selectClient(c)}
                >
                  <Users size={14} className="text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{c.name}</p>
                    {c.phone && <p className="text-xs text-muted-foreground">{c.phone}</p>}
                  </div>
                </button>
              ))}
            </div>
          )}
          {showClientSuggestions && formName.trim().length >= 2 && filteredClients.length === 0 && !selectedClientId && (
            <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-xl shadow-lg p-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <UserPlus size={14} />
                <span>Novo cliente será criado automaticamente</span>
              </div>
            </div>
          )}
        </div>
        <div>
          <Label>Telefone *</Label>
          <Input type="tel" value={formPhone} onChange={(e) => setFormPhone(phoneMask(e.target.value))} placeholder="(00) 00000-0000" className={inputH} />
        </div>
        <div>
          <Label>Data de interesse do evento (opcional)</Label>
          <Input type="date" value={formInterestDate} onChange={(e) => setFormInterestDate(e.target.value)} className={inputH} />
        </div>
        {dateConflicts.length > 0 && (
          <Alert variant="default" className="border-warning/50 bg-warning/10">
            <AlertTriangle className="h-4 w-4 text-warning" />
            <AlertTitle className="text-warning font-semibold text-sm">Atenção: já existe interesse nesta data</AlertTitle>
            <AlertDescription className="text-xs space-y-1 mt-1">
              {dateConflicts.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted-foreground">({c.phone})</span>
                  <Badge variant="outline" className="text-[9px] px-1.5 py-0">{c.type} — {c.stage}</Badge>
                </div>
              ))}
              <p className="text-muted-foreground mt-1">Você ainda pode salvar normalmente.</p>
            </AlertDescription>
          </Alert>
        )}
        <div>
          <Label>Evento que deseja</Label>
          <Select value={formEventType} onValueChange={setFormEventType}>
            <SelectTrigger className={inputH}><SelectValue placeholder="Selecione o tipo" /></SelectTrigger>
            <SelectContent>
              {EVENT_TYPES_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>Valor do evento</Label>
            <CurrencyInput value={formEventValue} onChange={setFormEventValue} placeholder="R$ 0,00" />
          </div>
          <div>
            <Label>% Sinal</Label>
            <NumericInput value={formDepositPercent} onChange={setFormDepositPercent} placeholder="0" />
          </div>
          <div>
            <Label>Qtd. pessoas</Label>
            <NumericInput value={formGuestCount} onChange={setFormGuestCount} placeholder="0" />
          </div>
        </div>
        <div>
          <Label>Data da visita *</Label>
          <Input type="date" value={formVisitDate} onChange={(e) => setFormVisitDate(e.target.value)} className={inputH} />
        </div>
        <div>
          <Label>Horário *</Label>
          <Input type="time" value={formVisitTime} onChange={(e) => setFormVisitTime(e.target.value)} className={inputH} />
        </div>
        <div>
          <Label>Origem do Lead *</Label>
          <Select value={formLeadSource} onValueChange={(v) => setFormLeadSource(v as LeadSource)}>
            <SelectTrigger className={inputH}><SelectValue /></SelectTrigger>
            <SelectContent>
              {LEAD_SOURCE_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Observações</Label>
          <Textarea value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="Anotações..." rows={3} />
        </div>
      </>
    );
  };

  const renderEditFormFields = (mobile: boolean) => {
    const inputH = mobile ? "h-12" : "h-12";
    return (
      <>
        <div><Label>Nome do cliente *</Label><Input className={inputH} value={editForm.clientName} onChange={(e) => setEditForm(p => ({ ...p, clientName: e.target.value }))} /></div>
        <div><Label>Telefone *</Label><Input className={inputH} type="tel" value={editForm.clientPhone} onChange={(e) => setEditForm(p => ({ ...p, clientPhone: phoneMask(e.target.value) }))} /></div>
        <div><Label>Data da visita *</Label><Input className={inputH} type="date" value={editForm.visitDate} onChange={(e) => setEditForm(p => ({ ...p, visitDate: e.target.value }))} /></div>
        <div><Label>Horário *</Label><Input className={inputH} type="time" value={editForm.visitTime} onChange={(e) => setEditForm(p => ({ ...p, visitTime: e.target.value }))} /></div>
        <div><Label>Data de interesse (opcional)</Label><Input className={inputH} type="date" value={editForm.interestEventDate} onChange={(e) => setEditForm(p => ({ ...p, interestEventDate: e.target.value }))} /></div>
        <div>
          <Label>Evento que deseja</Label>
          <Select value={editForm.eventTypeDesired} onValueChange={(v) => setEditForm(p => ({ ...p, eventTypeDesired: v }))}>
            <SelectTrigger className={inputH}><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>
              {EVENT_TYPES_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>Valor do evento</Label>
            <CurrencyInput value={editForm.eventValue} onChange={(v) => setEditForm(p => ({ ...p, eventValue: v }))} placeholder="R$ 0,00" />
          </div>
          <div>
            <Label>% Sinal</Label>
            <NumericInput value={editForm.depositPercent} onChange={(v) => setEditForm(p => ({ ...p, depositPercent: v }))} placeholder="0" />
          </div>
          <div>
            <Label>Qtd. pessoas</Label>
            <NumericInput value={editForm.guestCount} onChange={(v) => setEditForm(p => ({ ...p, guestCount: v }))} placeholder="0" />
          </div>
        </div>
        <div>
          <Label>Status</Label>
          <Select value={editForm.status} onValueChange={(v) => setEditForm(p => ({ ...p, status: v }))}>
            <SelectTrigger className={inputH}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Agendada">Agendada</SelectItem>
              <SelectItem value="Confirmada">Confirmada</SelectItem>
              <SelectItem value="Remarcada">Remarcada</SelectItem>
              <SelectItem value="Convertida em contrato">Convertida em contrato</SelectItem>
              <SelectItem value="Cancelada">Cancelada</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Origem do Lead</Label>
          <Select value={editForm.leadSource} onValueChange={(v) => setEditForm(p => ({ ...p, leadSource: v as LeadSource }))}>
            <SelectTrigger className={inputH}><SelectValue /></SelectTrigger>
            <SelectContent>
              {LEAD_SOURCE_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div><Label>Observações</Label><Textarea value={editForm.notes} onChange={(e) => setEditForm(p => ({ ...p, notes: e.target.value }))} rows={3} /></div>
      </>
    );
  };

  const handleEditSave = async () => {
    if (!detailVisit) return;
    if (!editForm.clientName.trim() || !editForm.visitDate || !editForm.visitTime) {
      toast.error("Preencha os campos obrigatórios"); return;
    }
    setEditSaving(true);
    try {
      const updates: Record<string, any> = {
        clientName: editForm.clientName.trim(),
        clientPhone: editForm.clientPhone.trim(),
        visitDate: editForm.visitDate,
        visitTime: editForm.visitTime,
        interestEventDate: editForm.interestEventDate || null,
        notes: editForm.notes.trim(),
        status: editForm.status,
        leadSource: editForm.leadSource,
        eventTypeDesired: editForm.eventTypeDesired,
        eventValue: editForm.eventValue,
        depositPercent: editForm.depositPercent,
        guestCount: editForm.guestCount,
      };
      await updateVisit(detailVisit.id, updates);
      if (editForm.status === "Cancelada" && detailVisit.googleEventId) {
        try {
          await deleteVisitGoogleEvent(detailVisit.id);
          toast.success("Visita cancelada e removida do Google Agenda!");
        } catch {
          toast.warning("Salvo no CRM, mas falhou remover do Google Agenda.");
        }
      } else {
        syncGoogleInBackground(detailVisit.id, "Salvo no CRM, mas falhou sincronizar com Google Agenda.");
        toast.success("Visita atualizada!");
      }
      // If status changed to Confirmada, show WhatsApp message
      if (editForm.status === "Confirmada" && detailVisit.status !== "Confirmada") {
        const updatedVisit = { ...detailVisit, ...updates, status: "Confirmada" };
        setConfirmMsgVisit(updatedVisit as Visit);
      }
      setEditing(false);
      setDetailVisit(null);
      loadVisits();
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    } finally {
      setEditSaving(false);
    }
  };

  const openEditForm = (visit: Visit) => {
    setEditForm({
      clientName: visit.clientName,
      clientPhone: visit.clientPhone,
      visitDate: visit.visitDate,
      visitTime: visit.visitTime.slice(0, 5),
      interestEventDate: visit.interestEventDate || "",
      notes: visit.notes || "",
      status: visit.status,
      leadSource: visit.leadSource || "Orgânico",
      eventTypeDesired: visit.eventTypeDesired || "",
      eventValue: visit.eventValue || 0,
      depositPercent: visit.depositPercent || 0,
      guestCount: visit.guestCount || 0,
    });
    setEditing(true);
  };

  const generateSlug = (name: string) => {
    return name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  };

  const handleGenerateLink = async (visit: Visit) => {
    try {
      const base = generateSlug(visit.clientName);
      // Verificação GLOBAL de disponibilidade (o RLS esconde visitas de outras
      // contas, o que fazia o slug colidir com o índice único → "já existe").
      const { data: freeSlug } = await (supabase.rpc as any)("visit_free_slug", { p_base: base, p_visit: visit.id });
      const finalSlug = (freeSlug as string) || `${base}-${visit.id.slice(0, 6)}`;

      await updateVisit(visit.id, { confirmation_slug: finalSlug } as any);
      toast.success("Link de confirmação gerado!");
      loadVisits();
      // Update detail visit with new slug
      setDetailVisit(prev => prev ? { ...prev, confirmationSlug: finalSlug } as Visit : null);
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    }
  };

  const getConfirmationUrl = (visit: Visit) => {
    return `${window.location.origin}/visita/${visit.confirmationSlug}`;
  };

  const renderDetailView = (visit: Visit) => (
    <div className="space-y-3">
      {/* Visita */}
      <div className="rounded-2xl border p-4" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
        <div className="flex items-center gap-2 mb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}><CalendarDays size={15} /></span>
          <p className="text-[13px] font-bold" style={{ color: "var(--fc-text-900)" }}>Visita</p>
          <Badge className={`ml-auto text-[10px] font-medium border rounded-full px-2.5 py-0.5 ${VISIT_STATUS_COLORS[visit.status as VisitStatus] || ""}`}>{visit.status}</Badge>
        </div>
        <div className="space-y-2.5 text-[13px]">
          <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Data</span><span className="font-semibold" style={{ color: "var(--fc-text-900)" }}>{format(new Date(visit.visitDate + "T12:00:00"), "dd/MM/yyyy")}</span></div>
          <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Horário</span><span className="font-semibold" style={{ color: "var(--fc-text-900)" }}>{visit.visitTime.slice(0, 5)}</span></div>
          {visit.confirmedAt && (<div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Confirmada em</span><span className="font-semibold text-green-600">{format(new Date(visit.confirmedAt), "dd/MM 'às' HH:mm")}</span></div>)}
        </div>
      </div>

      {/* Cliente */}
      <div className="rounded-2xl border p-4" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
        <div className="flex items-center gap-2 mb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: "#eff6ff", color: "#2563eb" }}><Users size={15} /></span>
          <p className="text-[13px] font-bold" style={{ color: "var(--fc-text-900)" }}>Cliente</p>
        </div>
        <div className="space-y-2.5 text-[13px]">
          <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Nome</span><span className="font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{visit.clientName}</span></div>
          <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Telefone</span><a href={`tel:${visit.clientPhone.replace(/\D/g, "")}`} className="font-semibold text-primary">{visit.clientPhone}</a></div>
          <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Origem</span><AttributionBadge origin={visit.leadSource} utmSource={visit.utmSource} utmCampaign={visit.utmCampaign} utmMedium={visit.utmMedium} metaAdId={visit.metaAdId} metaAdsetId={visit.metaAdsetId} metaCampaignId={visit.metaCampaignId} compact /></div>
          <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Cadastro</span><span style={{ color: "var(--fc-text-500)" }}>{format(new Date(visit.createdAt), "dd/MM/yyyy 'às' HH:mm")}</span></div>
        </div>
      </div>

      {/* Interesse no evento */}
      {(visit.interestEventDate || visit.eventTypeDesired || visit.eventValue > 0 || visit.depositPercent > 0 || visit.guestCount > 0) && (
        <div className="rounded-2xl border p-4" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
          <div className="flex items-center gap-2 mb-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: "#fffaeb", color: "#d97706" }}><DollarSign size={15} /></span>
            <p className="text-[13px] font-bold" style={{ color: "var(--fc-text-900)" }}>Interesse no evento</p>
          </div>
          <div className="space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Data de interesse</span><span className="font-semibold" style={{ color: "var(--fc-text-900)" }}>{visit.interestEventDate ? format(new Date(visit.interestEventDate + "T12:00:00"), "dd/MM/yyyy") : "—"}</span></div>
            {visit.eventTypeDesired && (<div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Evento desejado</span><span className="font-semibold" style={{ color: "var(--fc-text-900)" }}>{visit.eventTypeDesired}</span></div>)}
            {visit.eventValue > 0 && (<div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Valor do evento</span><span className="font-bold" style={{ color: "var(--fc-green-dk)" }}>{formatCurrency(visit.eventValue)}</span></div>)}
            {visit.depositPercent > 0 && (<div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Sinal</span><span className="font-semibold" style={{ color: "var(--fc-text-900)" }}>{visit.depositPercent}%{visit.eventValue > 0 ? ` (${formatCurrency(visit.eventValue * visit.depositPercent / 100)})` : ''}</span></div>)}
            {visit.guestCount > 0 && (<div className="flex items-center justify-between gap-3"><span style={{ color: "var(--fc-text-500)" }}>Pessoas</span><span className="font-semibold" style={{ color: "var(--fc-text-900)" }}>{visit.guestCount}</span></div>)}
          </div>
        </div>
      )}

      {visit.notes && (
        <div className="rounded-2xl border p-4" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
          <p className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: "var(--fc-text-400)" }}>Observações</p>
          <p className="text-[13px]" style={{ color: "var(--fc-text-700)" }}>{visit.notes}</p>
        </div>
      )}

      {/* Confirmation Link Section */}
      <div className="pt-3 border-t border-border">
        {visit.confirmationSlug ? (
          <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                <LinkIcon size={14} className="text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">Link de confirmação</p>
                <p className="text-[11px] text-muted-foreground">Envie ao cliente para confirmar a visita</p>
              </div>
            </div>
            <div
              className="bg-background rounded-xl p-3 border border-border cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={() => {
                navigator.clipboard.writeText(getConfirmationUrl(visit));
                toast.success("Link copiado com sucesso! ✅");
              }}
            >
              <p className="text-xs text-muted-foreground break-all select-all leading-relaxed">{getConfirmationUrl(visit)}</p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1 gap-1.5 h-11 rounded-xl font-semibold"
                onClick={() => {
                  navigator.clipboard.writeText(getConfirmationUrl(visit));
                  toast.success("Link copiado com sucesso! ✅");
                }}
              >
                <Copy size={14} /> Copiar link
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 h-11 rounded-xl px-4"
                onClick={() => window.open(`/visita/${visit.confirmationSlug}`, "_blank")}
              >
                <ExternalLink size={14} /> Abrir
              </Button>
            </div>

            {/* Confirmar visita com o cliente pelo WhatsApp (mensagem pronta) */}
            {visit.clientPhone && (
              <div className="pt-3 border-t border-border space-y-2">
                <div>
                  <p className="text-sm font-semibold">Confirmar com o cliente</p>
                  <p className="text-[11px] text-muted-foreground">Abre o WhatsApp com a mensagem pronta pedindo a confirmação</p>
                </div>
                <Button
                  size="sm"
                  className="w-full gap-1.5 h-11 rounded-xl bg-[#25D366] text-white hover:bg-[#1eb257]"
                  onClick={() => window.open(waLink(visit.clientPhone, buildConfirmRequestMessage(visit)), "_blank", "noopener,noreferrer")}
                >
                  <MessageCircle size={14} /> Confirmar no WhatsApp
                </Button>
              </div>
            )}
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="w-full gap-1.5 h-11 rounded-xl"
            onClick={() => handleGenerateLink(visit)}
          >
            <LinkIcon size={14} /> Gerar link de confirmação
          </Button>
        )}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="animate-fade-in space-y-6">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-10 w-full max-w-sm" />
        <Skeleton className="h-[300px] w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-wrap items-end justify-between gap-3"
      >
        <div>
          {!isMobile && (
            <>
              <h1 className="text-2xl font-bold tracking-tight" style={{ color: "var(--fc-text-900)", fontFamily: "var(--font-body)" }}>Agendar Visita</h1>
              <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>Gerencie visitas presenciais ao Espaço Lamoniê</p>
            </>
          )}
        </div>
        {!isMobile && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                const url = `${window.location.origin}/agendar-visita`;
                navigator.clipboard.writeText(url);
                toast.success("Link copiado!");
              }}
              className="gap-2"
            >
              <Link2 size={16} /> Copiar link
            </Button>
            <Button
              variant="outline"
              onClick={() => window.open("/agendar-visita", "_blank")}
              className="gap-2"
            >
              <ExternalLink size={16} /> Abrir página
            </Button>
            <Button onClick={() => { resetForm(); setModalOpen(true); }} className="gap-2">
              <Plus size={16} /> Nova visita
            </Button>
          </div>
        )}
      </motion.div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { key: "today", label: "Visitas Hoje", value: String(stats.visitsToday), icon: CalendarDays, color: "var(--fc-primary)", bg: "var(--fc-primary-lt)" },
          { key: "scheduled_today", label: `Agendadas Hoje · ${stats.spDayMonth}`, value: String(stats.scheduledToday), icon: Plus, color: "#2563eb", bg: "#eff6ff" },
          { key: "organic", label: "Orgânico", value: String(stats.organicCount), total: stats.totalLeads, icon: Users, color: "#16a34a", bg: "#f0fdf4" },
          { key: "paid_traffic", label: "Tráfego Pago", value: String(stats.paidCount), total: stats.totalLeads, icon: Megaphone, color: "#d97706", bg: "#fffaeb" },
          { key: "converted", label: "Convertidas", value: String(stats.convertedCount), total: stats.totalLeads, icon: Check, color: "#7c3aed", bg: "#f5f3ff", valueColor: "#7c3aed" },
        ].map((c) => {
          const active = filterStatus === c.key;
          return (
            <button
              key={c.key}
              onClick={() => setFilterStatus(active ? "all" : c.key)}
              className={`text-left rounded-[22px] border p-4 transition-all active:scale-[0.98] ${active ? "ring-1 ring-primary/30" : ""}`}
              style={{ background: "var(--fc-surface)", borderColor: active ? "var(--fc-primary)" : "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: "var(--fc-text-400)" }}>
                  {c.label}{active && " · filtrado"}
                </span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: c.bg, color: c.color }}>
                  <c.icon size={15} />
                </span>
              </div>
              <p className="text-2xl font-extrabold tracking-tight tabular-nums" style={{ color: c.valueColor || "var(--fc-text-900)" }}>
                {c.value}{typeof c.total === "number" && <span className="text-sm font-normal text-muted-foreground ml-1">/ {c.total}</span>}
              </p>
            </button>
          );
        })}
      </div>

      {/* Link de agendamento */}
      <ShareLinkCard
        url={`${window.location.origin}/agendar-visita`}
        title="Link público de agendamento de visitas"
        waText={`Agende sua visita ao Espaço Lamoniê: ${window.location.origin}/agendar-visita`}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 text-sm rounded-full"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={13} className="text-muted-foreground" />
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="h-9 text-xs w-40 rounded-lg">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="Agendada">Agendada</SelectItem>
              <SelectItem value="Confirmada">Confirmada</SelectItem>
              <SelectItem value="Remarcada">Remarcada</SelectItem>
              <SelectItem value="Cancelada">Cancelada</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Mobile: Cards / Desktop: Table */}
      {isMobile ? (
        <motion.div className="space-y-3" initial="hidden" animate="show" variants={cardContainer}>
          {filtered.length === 0 ? (
            <div className="text-center text-muted-foreground py-16 text-sm">
              <CalendarDays size={40} className="mx-auto mb-3 text-muted-foreground/30" />
              <p>Nenhuma visita encontrada</p>
            </div>
          ) : (
            filtered.map((v, i) => (
              <motion.div
                key={v.id}
                variants={capVariants(cardItem, i)}
                className={`rounded-[22px] border p-4 border-l-4 transition-all duration-200 active:scale-[0.99] ${VISIT_STATUS_BG[v.status as VisitStatus] || ""}`}
                style={{ background: "var(--fc-surface)", boxShadow: "var(--fc-shadow-sm)" }}
              >
                <div className="flex items-start gap-3 mb-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white" style={{ background: colorFromString(v.clientName) }}>
                    {initials(v.clientName)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-semibold text-base truncate">{v.clientName}</p>
                    <a
                      href={`tel:${v.clientPhone.replace(/\D/g, "")}`}
                      className="text-sm text-primary flex items-center gap-1.5 mt-0.5"
                    >
                      <Phone size={13} /> {v.clientPhone}
                    </a>
                  </div>
                  <Badge className={`text-[10px] font-semibold border rounded-full px-3 py-1 shrink-0 ${VISIT_STATUS_COLORS[v.status as VisitStatus] || ""}`}>
                    {v.status}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 mb-3">
                  <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
                    <CalendarDays size={14} className="text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">{format(new Date(v.visitDate + "T12:00:00"), "dd/MM/yyyy")}</span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
                    <Clock size={14} className="text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">{v.visitTime.slice(0, 5)}</span>
                  </div>
                </div>

                {(v.eventTypeDesired || v.guestCount > 0 || v.eventValue > 0) && (
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {v.eventTypeDesired && (
                      <span className="text-[11px] bg-accent text-accent-foreground rounded-lg px-2 py-1 font-medium">{v.eventTypeDesired}</span>
                    )}
                    {v.guestCount > 0 && (
                      <span className="text-[11px] bg-muted text-muted-foreground rounded-lg px-2 py-1 flex items-center gap-1">
                        <Users size={11} /> {v.guestCount} pessoas
                      </span>
                    )}
                    {v.eventValue > 0 && (
                      <span className="text-[11px] bg-success/10 text-success rounded-lg px-2 py-1 font-semibold flex items-center gap-1">
                        <DollarSign size={11} /> {formatCurrency(v.eventValue)}
                      </span>
                    )}
                  </div>
                )}

                {v.notes && (
                  <p className="text-xs text-muted-foreground bg-muted/40 rounded-xl p-2.5 mb-3 line-clamp-2">{v.notes}</p>
                )}

                {v.status !== "Cancelada" ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 gap-1.5 h-12 rounded-xl"
                      onClick={() => setDetailVisit(v)}
                    >
                      <Eye size={16} /> Detalhes
                    </Button>
                    {v.clientPhone && (
                      <Button asChild size="sm" variant="outline" className="h-12 px-3.5 rounded-xl text-emerald-600 hover:text-emerald-600 hover:bg-emerald-50 border-emerald-200">
                        <a href={waLink(v.clientPhone)} target="_blank" rel="noopener noreferrer" title="WhatsApp"><MessageCircle size={16} /></a>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-12 px-3.5 rounded-xl"
                      onClick={() => handleStatusChange(v, "Cancelada")}
                    >
                      <XIcon size={16} />
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 gap-1.5 h-12 rounded-xl"
                      onClick={() => setDetailVisit(v)}
                    >
                      <Eye size={16} /> Detalhes
                    </Button>
                  </div>
                )}
              </motion.div>
            ))
          )}
        </motion.div>
      ) : (
        /* Desktop Table */
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <table className="table-premium">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Telefone</th>
                <th>Evento</th>
                <th>Data Evento (interesse)</th>
                <th>Data da Visita</th>
                <th>Horário</th>
                <th>Status</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center text-muted-foreground py-12">
                    Nenhuma visita encontrada
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr key={v.id}>
                    <td className="font-medium text-sm">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white" style={{ background: colorFromString(v.clientName) }}>
                          {initials(v.clientName)}
                        </div>
                        <span className="truncate">{v.clientName}</span>
                      </div>
                    </td>
                    <td className="text-sm text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Phone size={12} /> {v.clientPhone}
                      </span>
                    </td>
                    <td className="text-sm text-muted-foreground">{v.eventTypeDesired || "—"}</td>
                    <td className="text-sm text-muted-foreground">
                      {v.interestEventDate
                        ? format(new Date(v.interestEventDate + "T12:00:00"), "dd/MM/yyyy")
                        : "—"}
                    </td>
                    <td className="text-sm">
                      <span className="flex items-center gap-1.5">
                        <CalendarDays size={12} className="text-muted-foreground" />
                        {format(new Date(v.visitDate + "T12:00:00"), "dd/MM/yyyy")}
                      </span>
                    </td>
                    <td className="text-sm">
                      <span className="flex items-center gap-1.5">
                        <Clock size={12} className="text-muted-foreground" />
                        {v.visitTime.slice(0, 5)}
                      </span>
                    </td>
                    <td>
                      <Badge className={`text-[10px] font-medium border rounded-full px-2.5 py-0.5 ${VISIT_STATUS_COLORS[v.status as VisitStatus] || ""}`}>
                        {v.status}
                      </Badge>
                    </td>
                    <td className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs gap-1"
                        onClick={() => setDetailVisit(v)}
                      >
                        <Eye size={12} /> Detalhes
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent hideClose className={isMobile ? "max-w-[100vw] w-full max-h-[92dvh] rounded-t-[28px] border-0 flex flex-col p-0" : "!block max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden"}>
          {isMobile ? (
            <>
              <div className="shrink-0 flex items-center justify-between border-b border-border px-4" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)", paddingBottom: "12px" }}>
                <h2 className="text-lg font-display font-semibold">Nova Visita</h2>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
                {renderFormFields(true)}
              </div>
              <div className="shrink-0 flex flex-col gap-2 px-4 pt-3 border-t border-border bg-background" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>
                <Button onClick={handleCreate} disabled={saving} className="h-12 w-full font-semibold">
                  {saving ? "Agendando..." : "Salvar visita"}
                </Button>
                <Button variant="outline" className="h-12 w-full" onClick={() => setModalOpen(false)}>Cancelar</Button>
              </div>
            </>
          ) : (
            <>
              <DialogHeader className="space-y-0">
                <div className="relative overflow-hidden rounded-2xl px-5 py-5 pr-14 flex items-center gap-3.5" style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 100%)" }}>
                  <div className="absolute -right-10 -top-10 w-32 h-32 rounded-full pointer-events-none" style={{ background: "rgba(255,255,255,0.07)" }} />
                  <button type="button" onClick={() => setModalOpen(false)} aria-label="Fechar" className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-xl text-white/85 hover:bg-white/15 transition-colors">
                    <XIcon size={18} />
                  </button>
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,0.18)" }}>
                    <CalendarDays size={20} className="text-white" />
                  </div>
                  <div className="relative min-w-0">
                    <DialogTitle className="font-display text-xl text-white leading-tight">Nova Visita</DialogTitle>
                    <p className="text-xs text-white/75 mt-1">Agende uma visita ao espaço</p>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-4">
                {renderFormFields(false)}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setModalOpen(false)}>Cancelar</Button>
                <Button onClick={handleCreate} disabled={saving} className="h-12 font-semibold">
                  {saving ? "Agendando..." : "Salvar visita"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Detail Modal */}
      <Dialog open={!!detailVisit} onOpenChange={(open) => { if (!open) { setDetailVisit(null); setEditing(false); } }}>
        <DialogContent hideClose={isMobile} className={isMobile ? "max-w-[100vw] w-full max-h-[94dvh] rounded-t-[28px] border-0 flex flex-col p-0" : "!block max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden"}>
          {detailVisit && (
            isMobile ? (
              <>
                <div className="shrink-0 flex items-center justify-between border-b border-border px-4" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)", paddingBottom: "12px" }}>
                  <h2 className="text-lg font-display font-semibold">Detalhes da Visita</h2>
                  <div className="flex items-center gap-1">
                    {!editing && detailVisit.status !== "Cancelada" && (
                      <button onClick={() => openEditForm(detailVisit)} className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-muted">
                        <Pencil size={18} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
                  {editing ? renderEditFormFields(true) : renderDetailView(detailVisit)}
                </div>

                <div className="shrink-0 flex flex-col gap-2 px-4 pt-3 border-t border-border bg-background" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>
                  {editing ? (
                    <>
                      <Button className="h-12 w-full font-semibold" disabled={editSaving} onClick={handleEditSave}>
                        {editSaving ? "Salvando..." : "Salvar alterações"}
                      </Button>
                      <Button variant="outline" className="h-12 w-full" onClick={() => setEditing(false)}>Cancelar edição</Button>
                    </>
                  ) : detailVisit.status !== "Cancelada" ? (
                    <>
                      <Button variant="destructive" className="h-12 w-full gap-1.5" onClick={() => handleStatusChange(detailVisit, "Cancelada")}>
                        <XIcon size={16} /> Cancelar visita
                      </Button>
                      <Button variant="outline" className="h-12 w-full gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={() => setDeleteConfirmVisit(detailVisit)}>
                        <Trash2 size={16} /> Excluir visita e cliente
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" className="h-12 w-full gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={() => setDeleteConfirmVisit(detailVisit)}>
                      <Trash2 size={16} /> Excluir visita e cliente
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-3 pr-8">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white" style={{ background: colorFromString(detailVisit.clientName) }}>
                      {initials(detailVisit.clientName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <DialogTitle className="font-display text-lg truncate">{detailVisit.clientName}</DialogTitle>
                        <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold shrink-0 ${VISIT_STATUS_COLORS[detailVisit.status as VisitStatus] || ""}`}>{detailVisit.status}</span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">Visita · {format(new Date(detailVisit.visitDate + "T12:00:00"), "dd/MM/yyyy")} {detailVisit.visitTime?.slice(0, 5)}</p>
                    </div>
                    {!editing && detailVisit.status !== "Cancelada" && (
                      <Button variant="ghost" size="sm" className="gap-1.5 h-8 shrink-0" onClick={() => openEditForm(detailVisit)}>
                        <Pencil size={14} /> Editar
                      </Button>
                    )}
                  </div>
                </DialogHeader>
                {editing ? (
                  <div className="space-y-4">
                    {renderEditFormFields(false)}
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>
                      <Button disabled={editSaving} onClick={handleEditSave}>{editSaving ? "Salvando..." : "Salvar alterações"}</Button>
                    </DialogFooter>
                  </div>
                ) : (
                  <>
                    {renderDetailView(detailVisit)}
                    {detailVisit.status !== "Cancelada" ? (
                      <DialogFooter className="flex-wrap gap-2">
                        {detailVisit.status !== "Remarcada" && (
                          <Button size="sm" variant="outline" className="gap-1.5 h-11" onClick={() => handleStatusChange(detailVisit, "Remarcada")}>
                            <RotateCcw size={14} /> Remarcar
                          </Button>
                        )}
                        <Button size="sm" variant="destructive" className="gap-1.5 h-11" onClick={() => handleStatusChange(detailVisit, "Cancelada")}>
                          <XIcon size={14} /> Cancelar
                        </Button>
                        <Button size="sm" variant="outline" className="gap-1.5 h-11 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={() => setDeleteConfirmVisit(detailVisit)}>
                          <Trash2 size={14} /> Excluir
                        </Button>
                      </DialogFooter>
                    ) : (
                      <DialogFooter>
                        <Button size="sm" variant="outline" className="gap-1.5 h-11 text-destructive border-destructive/30 hover:bg-destructive/10" onClick={() => setDeleteConfirmVisit(detailVisit)}>
                          <Trash2 size={14} /> Excluir visita e cliente
                        </Button>
                      </DialogFooter>
                    )}
                  </>
                )}
              </>
            )
          )}
        </DialogContent>
      </Dialog>

      {/* WhatsApp Confirmation Message Modal */}
      <Dialog open={!!confirmMsgVisit} onOpenChange={(open) => { if (!open) setConfirmMsgVisit(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <MessageCircle size={20} className="text-green-500" />
              Enviar confirmação no grupo
            </DialogTitle>
          </DialogHeader>
          {confirmMsgVisit && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-xl p-4 text-sm whitespace-pre-wrap border border-border">
                {buildWhatsAppMessage(confirmMsgVisit)}
              </div>
              <p className="text-xs text-muted-foreground">
                A mensagem será copiada. Cole no grupo do WhatsApp.
              </p>
              <div className="flex gap-2">
                <Button
                  className="flex-1 gap-2 bg-green-600 hover:bg-green-700 text-white"
                  onClick={() => {
                    const msg = buildWhatsAppMessage(confirmMsgVisit);
                    navigator.clipboard.writeText(msg).then(() => {
                      toast.success("Mensagem copiada!");
                    }).catch(() => {
                      toast.error("Não foi possível copiar");
                    });
                    window.open("https://web.whatsapp.com/", "_blank");
                    setConfirmMsgVisit(null);
                  }}
                >
                  <Copy size={16} /> Copiar e abrir WhatsApp
                </Button>
                <Button variant="outline" onClick={() => setConfirmMsgVisit(null)}>
                  Fechar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteConfirmVisit} onOpenChange={(open) => { if (!open) setDeleteConfirmVisit(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2 text-destructive">
              <Trash2 size={20} />
              Confirmar exclusão
            </DialogTitle>
          </DialogHeader>
          {deleteConfirmVisit && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Tem certeza que deseja excluir a visita de <strong>{deleteConfirmVisit.clientName}</strong>?
              </p>
              <p className="text-xs text-muted-foreground bg-muted/50 rounded-lg p-3">
                ⚠️ O cliente associado também será excluído, caso não tenha outros contratos ou visitas vinculadas.
              </p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setDeleteConfirmVisit(null)}>
                  Cancelar
                </Button>
                <Button variant="destructive" className="flex-1 gap-1.5" onClick={() => handleDeleteVisit(deleteConfirmVisit)}>
                  <Trash2 size={14} /> Excluir
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Post-Create Link Modal */}
      <Dialog open={!!createdVisitLink} onOpenChange={(open) => { if (!open) setCreatedVisitLink(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-success/15 flex items-center justify-center">
                <Check size={16} className="text-success" />
              </div>
              Visita agendada!
            </DialogTitle>
          </DialogHeader>
          {createdVisitLink && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Copie o link abaixo e envie ao cliente <strong>{createdVisitLink.visit.clientName}</strong> para confirmar a visita.
              </p>
              <div
                className="bg-muted/50 rounded-xl p-3 border border-border cursor-pointer hover:bg-muted transition-colors"
                onClick={() => {
                  navigator.clipboard.writeText(createdVisitLink.url);
                  toast.success("Link copiado com sucesso! ✅");
                }}
              >
                <p className="text-xs text-muted-foreground break-all select-all leading-relaxed">{createdVisitLink.url}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  className="flex-1 gap-1.5 h-11 rounded-xl font-semibold"
                  onClick={() => {
                    navigator.clipboard.writeText(createdVisitLink.url);
                    toast.success("Link copiado com sucesso! ✅");
                  }}
                >
                  <Copy size={14} /> Copiar link
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 h-11 rounded-xl px-4"
                  onClick={() => window.open(createdVisitLink.url, "_blank")}
                >
                  <ExternalLink size={14} /> Abrir
                </Button>
              </div>

              {/* Mensagem pronta para colar no grupo do WhatsApp */}
              <div className="pt-3 border-t border-border space-y-2">
                <div>
                  <p className="text-sm font-semibold">Mensagem para o grupo</p>
                  <p className="text-[11px] text-muted-foreground">Cole no grupo do WhatsApp da sua escolha</p>
                </div>
                <div
                  className="bg-muted/50 rounded-xl p-3 border border-border cursor-pointer hover:bg-muted transition-colors max-h-56 overflow-y-auto"
                  onClick={() => {
                    navigator.clipboard.writeText(buildGroupMessage(createdVisitLink.visit));
                    toast.success("Mensagem copiada!");
                  }}
                >
                  <pre className="text-xs text-foreground whitespace-pre-wrap break-words font-sans leading-relaxed select-all">{buildGroupMessage(createdVisitLink.visit)}</pre>
                </div>
                <Button
                  variant="outline"
                  className="w-full gap-1.5 h-11 rounded-xl"
                  onClick={() => {
                    navigator.clipboard.writeText(buildGroupMessage(createdVisitLink.visit));
                    toast.success("Mensagem copiada!");
                  }}
                >
                  <Copy size={14} /> Copiar mensagem
                </Button>
              </div>
              <Button variant="ghost" className="w-full text-xs" onClick={() => setCreatedVisitLink(null)}>
                Fechar
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
