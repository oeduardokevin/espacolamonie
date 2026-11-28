import { useEffect, useState, useCallback, useMemo } from "react";
import { capVariants } from "@/lib/listMotion";
import { motion } from "framer-motion";
import { parseLocalDate, formatDateBR } from "@/lib/dateUtils";
import { useSearchParams } from "react-router-dom";
import { Plus, Search, Eye, Pencil, Upload, Trash2, CalendarDays, Link2, ExternalLink, FileText, CalendarCheck, Activity, Check, ChevronsUpDown, MapPin, MessageCircle, Flame } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { GAS_FEE } from "@/lib/venueInfo";
import { useIsMobile } from "@/hooks/use-mobile";
import EmptyState from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { waLink } from "@/lib/contact";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import { getContracts, getClients, addContract, updateContract, deleteContract } from "@/data/store";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUS_COLORS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_COLORS } from "@/types";
import type { Contract, ContractStatus, EventType, Client, RentalType, ExtraHoursPosition } from "@/types";
import ContractDetailModal from "@/components/ContractDetailModal";
import { PaymentStatusSelect } from "@/components/ContractStatusSelect";
import { CurrencyInput, PercentInput } from "@/components/CurrencyInput";
import { triggerGoogleSync } from "@/lib/googleSync";
import { NumericInput } from "@/components/NumericInput";
import { DateInput } from "@/components/DateInput";
import { FieldLabel, FieldError } from "@/components/FieldLabel";
import ImportContractModal from "@/components/ImportContractModal";
import GenerateContractModal from "@/components/GenerateContractModal";
import { supabase } from "@/integrations/supabase/client";
import { AttributionBadge } from "@/components/AttributionBadge";
import ReservationCountdown from "@/components/ReservationCountdown";
import { docDigits } from "@/lib/document";
import { getAuthUser } from "@/lib/authUser";

// Entrada dos itens da lista (só os primeiros animam — ver capVariants).
const LIST_ITEM_VARIANTS = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 380, damping: 28 } } };

const EVENT_TYPES: EventType[] = [
  "Aniversário 15 anos", "Aniversário Adulto", "Aniversário Infantil", "Casamento",
  "Chá de bebê", "Chá de fraldas", "Chá de panela", "Chá de revelação",
  "Confraternização", "Evento Corporativo", "Recepção de casamento",
];

const RENTAL_TYPES: RentalType[] = ["Locação (1 dia)", "Locação (2 dias)"];

const EVENT_TIME_SLOTS = [
  "08:00 às 20:00",
  "09:00 às 21:00",
  "10:00 às 22:00",
  "11:00 às 23:00",
];

const EXTRA_HOURS_OPTIONS = [
  { value: "0", label: "Sem hora extra" },
  { value: "1", label: "1 hora extra" },
  { value: "2", label: "2 horas extras" },
  { value: "3", label: "3 horas extras" },
];

function cobrancaMsg(clientName: string, remaining: number, pixKey: string) {
  const valor = remaining.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  let m = `Olá ${clientName}! Passando para lembrar sobre o pagamento do seu evento no Espaço Lamoniê. Valor pendente: ${valor}.`;
  if (pixKey) m += `\n\nChave PIX: ${pixKey}`;
  return m;
}

const emptyForm = {
  clientId: "", eventType: "Aniversário Infantil" as EventType, eventDate: "", eventDateEnd: "",
  rentalType: "Locação (1 dia)" as RentalType, eventTime: "",
  extraHours: 0, extraHoursPosition: "after" as ExtraHoursPosition,
  gasFee: 0,
  guestCount: 0, totalValue: 0, depositPercent: 30,
  status: "awaiting_documents" as ContractStatus, paymentStatus: "pending" as Contract["paymentStatus"],
};

export default function Contracts() {
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [pixKey, setPixKey] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("attention");
  const [contractDateFrom, setContractDateFrom] = useState("");
  const [contractDateTo, setContractDateTo] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Contract | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Contract | null>(null);
  const [autoGenerateContract, setAutoGenerateContract] = useState<Contract | null>(null);
  const [autoGenerateClient, setAutoGenerateClient] = useState<Client | null>(null);
  const [clientSearchOpen, setClientSearchOpen] = useState(false);
  const [selectedClientOrigin, setSelectedClientOrigin] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Cupom / indicação
  const [couponCode, setCouponCode] = useState("");
  const [couponApplied, setCouponApplied] = useState<{ id: string; code: string; discount_type: string; discount_value: number; times_used: number } | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);

  const couponDiscount = (() => {
    if (!couponApplied || !form.totalValue) return 0;
    const d = couponApplied.discount_type === "percent"
      ? (form.totalValue * couponApplied.discount_value) / 100
      : couponApplied.discount_value;
    return Math.min(Math.max(0, d), form.totalValue);
  })();

  const applyCoupon = async () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) { setCouponApplied(null); return; }
    setCouponChecking(true);
    try {
      const { data } = await (supabase.from("coupons" as any) as any)
        .select("id, code, discount_type, discount_value, times_used, active, expires_at, usage_limit")
        .ilike("code", code).eq("active", true).maybeSingle();
      if (!data) { setCouponApplied(null); toast.error("Cupom inválido ou inativo"); return; }
      if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) { setCouponApplied(null); toast.error("Cupom expirado"); return; }
      if (data.usage_limit != null && Number(data.times_used) >= Number(data.usage_limit)) { setCouponApplied(null); toast.error("Cupom atingiu o limite de usos"); return; }
      setCouponApplied(data);
      toast.success(`Cupom ${data.code} aplicado`);
    } finally {
      setCouponChecking(false);
    }
  };

  // Crédito de indicador aplicado numa locação futura (teto 50% da locação)
  const [creditReferrer, setCreditReferrer] = useState("");
  const [creditAvail, setCreditAvail] = useState<number | null>(null);
  const [creditApply, setCreditApply] = useState("");
  const [creditChecking, setCreditChecking] = useState(false);
  const creditMax = Math.min(creditAvail || 0, (form.totalValue || 0) * 0.5);

  const checkCredit = async () => {
    const name = creditReferrer.trim();
    if (!name) { setCreditAvail(null); return; }
    setCreditChecking(true);
    try {
      const { data } = await (supabase.from("referrer_credits" as any) as any)
        .select("credit_amount, used_amount, expires_at, status").ilike("referrer_name", name);
      const now = Date.now();
      const avail = (data || [])
        .filter((c: any) => !["canceled", "expired", "used"].includes(c.status) && (!c.expires_at || new Date(c.expires_at).getTime() > now))
        .reduce((s: number, c: any) => s + Math.max(0, Number(c.credit_amount) - Number(c.used_amount)), 0);
      setCreditAvail(avail);
      const suggested = Math.min(avail, (form.totalValue || 0) * 0.5);
      setCreditApply(suggested > 0 ? suggested.toFixed(2) : "");
      if (avail <= 0) toast.info("Nenhum crédito disponível para esse indicador");
    } finally { setCreditChecking(false); }
  };

  const validateField = (field: string, value: any, currentForm = form): string => {
    switch (field) {
      case "clientId":
        return !value ? "Selecione um cliente" : "";
      case "eventDate":
        return !value ? "A data do evento é obrigatória" : "";
      case "eventDateEnd":
        return currentForm.rentalType === "Locação (2 dias)" && !value ? "Informe a data fim" : "";
      default:
        return "";
    }
  };

  const setFieldError = (field: string, message: string) => {
    setErrors(prev => {
      const next = { ...prev };
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  };

  const load = async () => {
    try {
      // As três consultas em paralelo (antes a de day use esperava as outras).
      const [c, cl, { data: duRows }] = await Promise.all([
        getContracts(),
        getClients(),
        // Day use tem aba própria — sai desta lista.
        supabase.from("contracts").select("id").eq("is_day_use", true),
      ]);
      const duIds = new Set((duRows || []).map((r: any) => r.id));
      setContracts(c.filter(x => !duIds.has(x.id))); setClients(cl);
    } catch {} finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  // Load default PIX key for "Cobrar no WhatsApp"
  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await getAuthUser();
        if (!user) return;
        const { data } = await supabase
          .from("company_settings")
          .select("default_pix_key")
          .eq("user_id", user.id)
          .maybeSingle();
        if ((data as any)?.default_pix_key) setPixKey((data as any).default_pix_key);
      } catch {}
    })();
  }, []);

  // Handle query params from dashboard alerts and QuickActions
  useEffect(() => {
    const paymentParam = searchParams.get("payment");
    const highlightParam = searchParams.get("highlight");
    const newParam = searchParams.get("new");
    if (paymentParam === "pending_urgent") {
      setPaymentFilter("pending_urgent");
      setSearchParams({}, { replace: true });
    }
    if (highlightParam) {
      setDetailId(highlightParam);
      setSearchParams({}, { replace: true });
    }
    if (newParam === "1") {
      setEditing(null);
      setForm(emptyForm);
      setOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const clientMap = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c])), [clients]);

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const getLocalDateStr = (isoStr: string) => {
    const d = new Date(isoStr);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const hasContractDateFilter = Boolean(contractDateFrom || contractDateTo);
  const contractDateRange = useMemo(() => {
    if (!contractDateFrom && !contractDateTo) return null;
    const start = contractDateFrom || contractDateTo;
    const end = contractDateTo || contractDateFrom;
    return start <= end ? { start, end } : { start: end, end: start };
  }, [contractDateFrom, contractDateTo]);
  const contractDateFilterLabel = (() => {
    if (!contractDateRange) return "Período dos contratos";
    if (contractDateRange.start === contractDateRange.end) return formatDateBR(contractDateRange.start);
    return `${formatDateBR(contractDateRange.start)} até ${formatDateBR(contractDateRange.end)}`;
  })();

  const searchDigits = docDigits(search);
  const searchLower = search.toLowerCase();
  const filtered = contracts.filter((c) => {
    const client = clientMap[c.clientId];
    const matchSearch = !search ||
      (client?.name || "").toLowerCase().includes(searchLower) ||
      (!!searchDigits && docDigits(client?.cpf).includes(searchDigits));

    let matchStatus = true;
    if (statusFilter === "created_today") {
      matchStatus = getLocalDateStr(c.createdAt || "") === todayStr;
    } else if (statusFilter === "created_month") {
      const d = new Date(c.createdAt || c.eventDate);
      matchStatus = d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    } else if (statusFilter === "created_last_month") {
      const d = new Date(c.createdAt || c.eventDate);
      const pm = currentMonth === 0 ? 11 : currentMonth - 1;
      const py = currentMonth === 0 ? currentYear - 1 : currentYear;
      matchStatus = d.getMonth() === pm && d.getFullYear() === py;
    } else if (statusFilter === "active_only") {
      matchStatus = c.status !== "cancelled";
    } else if (statusFilter !== "all") {
      matchStatus = c.status === statusFilter;
    }

    let matchPayment = true;
    if (paymentFilter === "pending_urgent") {
      const sevenDays = new Date();
      sevenDays.setDate(sevenDays.getDate() + 7);
      const eventDate = parseLocalDate(c.eventDate);
      matchPayment = c.paymentStatus !== "paid_full" && c.status !== "cancelled" && eventDate >= new Date() && eventDate <= sevenDays;
    } else if (paymentFilter === "sinal_pendente") {
      if (c.status === "cancelled" || c.paymentStatus === "paid_full") {
        matchPayment = false;
      } else {
        const depositTarget = (c.totalValue * c.depositPercent) / 100;
        const paid = c.totalValue - c.remainingValue;
        matchPayment = paid < depositTarget;
      }
    } else if (paymentFilter !== "all") {
      matchPayment = c.paymentStatus === paymentFilter;
    }

    let matchContractDate = true;
    if (contractDateRange) {
      const createdDate = getLocalDateStr(c.createdAt || c.eventDate);
      matchContractDate = createdDate >= contractDateRange.start && createdDate <= contractDateRange.end;
    }

    return matchSearch && matchStatus && matchPayment && matchContractDate;
  }).sort((a, b) => {
    // Recência por "alteração" (updated_at), com fallback para criação.
    const recency = (c: Contract) => c.updatedAt || c.createdAt || "";
    // Prioridade de atenção: precisa de ação (assinatura/pagamento pendente) primeiro,
    // ativos normais depois, cancelados/expirados por último.
    const attentionRank = (c: Contract) => {
      if (c.status === "cancelled" || c.status === "expired") return 0;
      const signaturePending = c.status === "awaiting_documents" || c.status === "awaiting_signature";
      const paymentPending = c.paymentStatus !== "paid_full";
      return signaturePending || paymentPending ? 2 : 1;
    };
    const byAttention = () => {
      const ra = attentionRank(a), rb = attentionRank(b);
      if (ra !== rb) return rb - ra;            // maior prioridade primeiro
      return recency(b).localeCompare(recency(a)); // dentro do grupo: alteração mais recente
    };

    switch (sortBy) {
      case "date_asc":   return a.eventDate.localeCompare(b.eventDate);
      case "date_desc":  return b.eventDate.localeCompare(a.eventDate);
      case "value_desc": return b.totalValue - a.totalValue;
      case "value_asc":  return a.totalValue - b.totalValue;
      case "status":     return (a.status || "").localeCompare(b.status || "");
      case "recent":     return recency(b).localeCompare(recency(a));
      case "attention":  return byAttention();
      default:           return byAttention();
    }
  });

  const openNew = () => {
    if (clients.length === 0) { toast.error("Cadastre um cliente antes de criar um contrato"); return; }
    // clients already sorted by created_at desc — pick most recent
    const mostRecent = clients[0];
    setEditing(null); setForm({ ...emptyForm, clientId: mostRecent.id, rentalType: "Locação (1 dia)", eventDateEnd: "" }); setOpen(true);
    setSelectedClientOrigin(mostRecent.utmSource || "");
    setErrors({});
    setCouponCode(""); setCouponApplied(null);
    setCreditReferrer(""); setCreditAvail(null); setCreditApply("");
    autoFillFromClient(mostRecent.id);
  };

  const autoFillFromClient = async (clientId: string) => {
    try {
      const { data: visitRows } = await supabase
        .from("visits")
        .select("*")
        .eq("client_id", clientId)
        .order("created_at", { ascending: false })
        .limit(1);
      if (visitRows && visitRows.length > 0) {
        const v = visitRows[0];
        const updates: Record<string, any> = {};
        if (v.event_type_desired) {
          if (EVENT_TYPES.includes(v.event_type_desired as EventType)) {
            updates.eventType = v.event_type_desired;
          }
        }
        if (v.interest_event_date) updates.eventDate = v.interest_event_date;
        if (v.guest_count > 0) updates.guestCount = v.guest_count;
        if (Number(v.event_value) > 0) updates.totalValue = Number(v.event_value);
        if (Number(v.deposit_percent) > 0) updates.depositPercent = Number(v.deposit_percent);
        if (Object.keys(updates).length > 0) {
          setForm(prev => ({ ...prev, ...updates }));
          toast.info("Dados preenchidos automaticamente com base na visita", { duration: 3000 });
        }
      }
    } catch {}
  };

  const openEdit = (c: Contract) => {
    setEditing(c);
    setForm({ clientId: c.clientId, eventType: c.eventType, eventDate: c.eventDate, eventDateEnd: c.eventDateEnd || "", rentalType: c.rentalType || "Locação (1 dia)", eventTime: c.eventTime, extraHours: c.extraHours || 0, extraHoursPosition: c.extraHoursPosition || "after", gasFee: c.gasFee || 0, guestCount: c.guestCount, totalValue: c.totalValue, depositPercent: c.depositPercent, status: c.status, paymentStatus: c.paymentStatus });
    setSelectedClientOrigin(clientMap[c.clientId]?.utmSource || "");
    setErrors({});
    setCouponCode(""); setCouponApplied(null);
    setCreditReferrer(""); setCreditAvail(null); setCreditApply("");
    setOpen(true);
  };

  const handleSave = async () => {
    // Run all required-field validations and aggregate errors
    const newErrors: Record<string, string> = {};
    const fieldsToValidate = ["clientId", "eventDate", "eventDateEnd"] as const;
    fieldsToValidate.forEach(f => {
      const msg = validateField(f, (form as any)[f]);
      if (msg) newErrors[f] = msg;
    });
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      toast.error("Verifique os campos obrigatórios destacados");
      return;
    }
    setErrors({});
    if (!editing || form.eventDate !== editing.eventDate) {
      const conflict = contracts.find(
        (c) => c.eventDate === form.eventDate && c.status !== "cancelled" && c.id !== editing?.id
      );
      if (conflict) {
        const conflictClient = clientMap[conflict.clientId]?.name || "outro evento";
        toast.error(`Data bloqueada! Já existe um evento em ${formatDateBR(form.eventDate)} (${conflictClient})`);
        return;
      }
    }
    try {
      if (editing) {
        const paymentStatusChanged = form.paymentStatus !== editing.paymentStatus;
        const updates: Record<string, any> = { ...form };
        if (paymentStatusChanged) {
          updates.paymentStatus = form.paymentStatus;
        }
        await updateContract(editing.id, updates);
        toast.success("Contrato salvo com sucesso");
        // Sync to Google Calendar on edit too
        triggerGoogleSync(editing.id);
      } else {
        // Find linked visit for this client
        let visitId: string | undefined;
        let visitOrigin = "";
        try {
          const { data: visitRows } = await supabase
            .from("visits")
            .select("id, lead_source")
            .eq("client_id", form.clientId)
            .order("created_at", { ascending: false })
            .limit(1);
          if (visitRows && visitRows.length > 0) {
            visitId = visitRows[0].id;
            visitOrigin = (visitRows[0] as any).lead_source || "";
          }
        } catch {}

        // Determine origin: client > visit > fallback
        const clientOrigin = selectedClientOrigin || "";
        const finalOrigin = clientOrigin || visitOrigin || "Orgânico";

        // Aplica cupom/indicação (se houver): desconta do total e registra no contrato.
        const finalTotal = Math.max(0, form.totalValue - couponDiscount);
        const newContract = await addContract({ ...form, totalValue: finalTotal, visitId, source: finalOrigin });
        if (couponApplied && couponDiscount > 0) {
          try {
            const upd: any = { coupon_code: couponApplied.code, discount_value: couponDiscount };
            // Origem: marca como "Indicação" apenas se ainda for genérica (preserva origem mais específica)
            if (finalOrigin === "Orgânico") upd.source = "Indicação";
            await (supabase.from("contracts") as any).update(upd).eq("id", newContract.id);
            await (supabase.from("coupons" as any) as any).update({ times_used: couponApplied.times_used + 1 }).eq("id", couponApplied.id);
            const { data: { user } } = await getAuthUser();
            await (supabase.from("referral_coupon_usages" as any) as any).insert({
              user_id: user?.id, coupon_id: couponApplied.id, contract_id: newContract.id,
              customer_id: newContract.clientId, original_amount: form.totalValue,
              discount_amount: couponDiscount, final_amount: finalTotal, status: "applied_to_contract",
            });
          } catch {}
          toast.success(`Cupom ${couponApplied.code} aplicado: -${fmt(couponDiscount)}`);
        }
        // Aplica crédito de indicador (locação futura), validado no banco (teto 50%)
        const applyAmt = parseFloat((creditApply || "").replace(",", "."));
        if (creditReferrer.trim() && applyAmt > 0) {
          try {
            const { data: applied } = await supabase.rpc("use_referrer_credit" as any, { p_contract_id: newContract.id, p_amount: applyAmt, p_referrer: creditReferrer.trim() });
            if (applied && Number(applied) > 0) toast.success(`Crédito de indicação aplicado: ${fmt(Number(applied))}`);
          } catch {}
        }
        toast.success("Contrato criado com sucesso");
        triggerGoogleSync(newContract.id);
        const createdClient = clients.find((c) => c.id === newContract.clientId) || clientMap[newContract.clientId];
        if (createdClient) {
          setAutoGenerateContract(newContract);
          setAutoGenerateClient(createdClient);
        }

        // Auto-update visit status to "Convertida em contrato"
        if (visitId) {
          try {
            const { updateVisit } = await import("@/data/visitStore");
            await updateVisit(visitId, { status: "Convertida em contrato" });
          } catch {}
        }
      }
      setOpen(false); await load();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const set = (field: string, value: any) => setForm((p) => ({ ...p, [field]: value }));
  const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const depositValue = (form.totalValue * form.depositPercent) / 100;

  const contractsThisMonth = contracts.filter((c) => {
    const d = new Date(c.createdAt || c.eventDate);
    return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
  }).length;

  const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
  const prevMonthYear = currentMonth === 0 ? currentYear - 1 : currentYear;
  const contractsLastMonth = contracts.filter((c) => {
    const d = new Date(c.createdAt || c.eventDate);
    return d.getMonth() === prevMonth && d.getFullYear() === prevMonthYear;
  }).length;

  const contractsInSelectedPeriod = contracts.filter((c) => {
    if (!contractDateRange) return true;
    const createdDate = getLocalDateStr(c.createdAt || c.eventDate);
    return createdDate >= contractDateRange.start && createdDate <= contractDateRange.end;
  }).length;

  const activeContractsList = contracts.filter((c) => c.status !== "cancelled" && c.status !== "expired");
  const activeContracts = activeContractsList.length;
  const activeContractsValue = activeContractsList.reduce((s, c) => s + c.totalValue, 0);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!isMobile && (
            <>
              <h1 className="text-3xl font-display font-semibold tracking-tight">Contratos</h1>
              <p className="text-sm text-muted-foreground mt-1">Gestão de contratos e eventos</p>
            </>
          )}
        </div>
        {!isMobile && (
          <div className="flex gap-2">
            <Button variant="outline" className="gap-2" onClick={() => setImportOpen(true)}>
              <Upload size={16} /> Importar PDF
            </Button>
            <Button onClick={openNew} className="gap-2">
              <Plus size={16} /> Novo contrato
            </Button>
          </div>
        )}
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            key: "total_contracts",
            label: contractDateRange ? "No período" : "Total contratos",
            value: String(contractsInSelectedPeriod),
            sub: contractDateRange ? contractDateFilterLabel : undefined,
            icon: CalendarCheck,
            color: "var(--fc-primary)",
            bg: "var(--fc-primary-lt)",
            clickable: false,
          },
          { key: "created_month", label: "Este mês", value: String(contractsThisMonth), icon: FileText, color: "#2563eb", bg: "#eff6ff", clickable: true },
          { key: "created_last_month", label: "Mês anterior", value: String(contractsLastMonth), icon: CalendarDays, color: "#64748b", bg: "#f1f5f9", clickable: true },
          { key: "active_only", label: "Ativos", value: String(activeContracts), sub: fmt(activeContractsValue), icon: Activity, color: "#16a34a", bg: "#f0fdf4", clickable: true },
        ].map((c) => {
          const active = statusFilter === c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => c.clickable && setStatusFilter(active ? "all" : c.key)}
              className={`text-left rounded-[22px] border p-4 transition-all ${c.clickable ? "active:scale-[0.98]" : "cursor-default"} ${active ? "ring-1 ring-primary/30" : ""}`}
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
              <p className="text-2xl font-extrabold tracking-tight tabular-nums" style={{ color: "var(--fc-text-900)" }}>{c.value}</p>
              {c.sub && (
                <p
                  className="text-[11px] font-semibold tabular-nums mt-0.5 truncate"
                  style={{ color: c.key === "total_contracts" ? "var(--fc-primary)" : "#16a34a" }}
                >
                  {c.sub}
                </p>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar por nome ou CPF/CNPJ" className="pl-9 h-10 text-sm rounded-full" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {!isMobile && (
          <>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px] h-9 text-sm rounded-lg">
                <SelectValue placeholder="Todos os status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os status</SelectItem>
                {Object.entries(CONTRACT_STATUS_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className={`w-[220px] h-9 text-sm rounded-lg ${paymentFilter !== "all" ? "border-danger/50 bg-danger/5" : ""}`}>
                <SelectValue placeholder="Todos os pagamentos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os pagamentos</SelectItem>
                <SelectItem value="pending_urgent">⚠ Pendentes (próx. 7 dias)</SelectItem>
                <SelectItem value="sinal_pendente">💰 Sinal pendente</SelectItem>
                {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-[260px] h-9 justify-start gap-2 rounded-lg px-3 text-sm font-normal",
                    hasContractDateFilter && "border-primary/50 bg-primary/5 text-primary",
                  )}
                >
                  <CalendarDays size={15} />
                  <span className="truncate">{contractDateFilterLabel}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[320px] p-4" align="end">
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold">Filtrar por data do contrato</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Mostra contratos criados entre uma data e outra.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">De</Label>
                      <DateInput value={contractDateFrom} onChange={setContractDateFrom} max={contractDateTo || undefined} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Até</Label>
                      <DateInput value={contractDateTo} onChange={setContractDateTo} min={contractDateFrom || undefined} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2">
                    <span className="text-xs text-muted-foreground">Contratos no período</span>
                    <span className="text-sm font-bold tabular-nums">{filtered.length}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    disabled={!hasContractDateFilter}
                    onClick={() => { setContractDateFrom(""); setContractDateTo(""); }}
                  >
                    Limpar período
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </>
        )}
      </div>

      {/* Mobile quick filter chips */}
      {isMobile && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mt-2">
          {[
            { label: "Todos", status: "all", payment: "all" },
            { label: "⚠ Cobrar 7d", status: "all", payment: "pending_urgent" },
            { label: "💰 Sinal pendente", status: "all", payment: "sinal_pendente" },
            { label: "Ativos", status: "active_only", payment: "all" },
            { label: "A assinar", status: "awaiting_signature", payment: "all" },
            { label: "Confirmados", status: "confirmed", payment: "all" },
          ].map((chip) => {
            const active = statusFilter === chip.status && paymentFilter === chip.payment;
            return (
              <button
                key={chip.label}
                onClick={() => { setStatusFilter(chip.status); setPaymentFilter(chip.payment); }}
                className="shrink-0 rounded-full px-3.5 h-8 text-xs font-semibold whitespace-nowrap border transition-colors"
                style={{
                  background: active ? "var(--fc-primary)" : "var(--fc-surface)",
                  color: active ? "#fff" : "var(--fc-text-500)",
                  borderColor: active ? "var(--fc-primary)" : "var(--fc-border)",
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {isMobile && (
        <div className="grid gap-2 -mt-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "w-full h-10 justify-start gap-2 rounded-lg px-3 text-sm font-normal",
                  hasContractDateFilter && "border-primary/50 bg-primary/5 text-primary",
                )}
              >
                <CalendarDays size={15} />
                <span className="truncate">{contractDateFilterLabel}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[calc(100vw-32px)] p-4" align="start">
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-semibold">Filtrar por data do contrato</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Mostra contratos criados entre uma data e outra.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">De</Label>
                    <DateInput value={contractDateFrom} onChange={setContractDateFrom} max={contractDateTo || undefined} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Até</Label>
                    <DateInput value={contractDateTo} onChange={setContractDateTo} min={contractDateFrom || undefined} />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2">
                  <span className="text-xs text-muted-foreground">Contratos no período</span>
                  <span className="text-sm font-bold tabular-nums">{filtered.length}</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  disabled={!hasContractDateFilter}
                  onClick={() => { setContractDateFrom(""); setContractDateTo(""); }}
                >
                  Limpar período
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-full h-9 text-sm rounded-lg">
              <SelectValue placeholder="Ordenar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date_desc">Ordenar: Data ↓ (recente)</SelectItem>
              <SelectItem value="date_asc">Ordenar: Data ↑ (antiga)</SelectItem>
              <SelectItem value="value_desc">Ordenar: Valor ↓ (maior)</SelectItem>
              <SelectItem value="value_asc">Ordenar: Valor ↑ (menor)</SelectItem>
              <SelectItem value="status">Ordenar: Status</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {isMobile ? (
        <motion.div
          className="space-y-3"
          initial="hidden"
          animate="show"
          variants={{ hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.055 } } }}
        >
          {loading ? (
            [...Array(3)].map((_, i) => (
              <div key={i} className="rounded-2xl border p-4 space-y-3" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
                <div className="flex justify-between"><Skeleton className="h-4 w-1/2 rounded" /><Skeleton className="h-5 w-20 rounded-full" /></div>
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
            ))
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={search ? "Nenhum contrato encontrado" : "Nenhum contrato ainda"}
              description={search ? "Tente outro termo de busca." : "Crie seu primeiro contrato para começar."}
              action={search ? undefined : { label: "Novo contrato", onClick: openNew, icon: Plus }}
            />
          ) : (
            filtered.map((c, i) => {
              const isCancelled = c.status === "cancelled" || c.status === "expired";
              const statusLabel = CONTRACT_STATUS_LABELS[c.status] || c.status;
              const statusColor = CONTRACT_STATUS_COLORS[c.status] || "";
              const paymentLabel = PAYMENT_STATUS_LABELS[c.paymentStatus] || c.paymentStatus;
              const paymentColor = PAYMENT_STATUS_COLORS[c.paymentStatus] || "";
              const isGuaranteed = (c.status === "signed" || c.status === "confirmed") && c.paymentStatus !== "pending";
              return (
                <motion.div
                  key={c.id}
                  variants={capVariants(LIST_ITEM_VARIANTS, i)}
                  className={`rounded-[22px] border overflow-hidden transition-all duration-200 active:scale-[0.99] ${isCancelled ? "opacity-50" : ""}`}
                  style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
                >
                  <div className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-semibold text-base truncate">{clientMap[c.clientId]?.name || "—"}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <p className="text-xs text-muted-foreground">{c.eventType}</p>
                          <AttributionBadge origin={c.source} utmSource={c.utmSource} utmCampaign={c.utmCampaign} utmMedium={c.utmMedium} metaAdId={c.metaAdId} metaAdsetId={c.metaAdsetId} metaCampaignId={c.metaCampaignId} compact />
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge className={`text-[10px] font-semibold border rounded-full px-3 py-1 ${statusColor}`}>
                          {statusLabel}
                        </Badge>
                        <Badge className={`text-[10px] font-medium border rounded-full px-2.5 py-0.5 ${paymentColor}`}>
                          {paymentLabel}
                        </Badge>
                      </div>
                    </div>

                    {/* Reservation countdown */}
                    {c.reservedUntil && !isCancelled && (
                      <div className="mb-3">
                        <ReservationCountdown reservedUntil={c.reservedUntil} isGuaranteed={isGuaranteed} variant="compact" />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2">
                        <CalendarDays size={14} className="text-muted-foreground shrink-0" />
                        <span className="text-sm font-medium">
                          {formatDateBR(c.eventDate)}
                          {c.eventDateEnd && <span className="text-xs text-muted-foreground"> – {formatDateBR(c.eventDateEnd)}</span>}
                        </span>
                      </div>
                      <div className="flex items-center justify-center rounded-xl bg-primary/8 px-3 py-2">
                        <span className="text-sm font-display font-bold text-primary">{fmt(c.totalValue)}</span>
                      </div>
                    </div>

                    {!isCancelled && (
                      <div className="grid grid-cols-2 gap-2 mb-3">
                        <div className="rounded-xl bg-success/8 px-3 py-2 text-center">
                          <p className="text-[10px] text-muted-foreground uppercase font-medium tracking-wider">Sinal</p>
                          <p className="text-sm font-bold text-success">{fmt(c.depositValue)}</p>
                        </div>
                        <div className="rounded-xl bg-warning/8 px-3 py-2 text-center">
                          <p className="text-[10px] text-muted-foreground uppercase font-medium tracking-wider">Restante</p>
                          <p className="text-sm font-bold text-warning">{fmt(c.remainingValue)}</p>
                        </div>
                      </div>
                    )}

                    {/* Payment progress */}
                    {!isCancelled && c.totalValue > 0 && (() => {
                      const paid = Math.max(0, c.totalValue - c.remainingValue);
                      const pct = Math.min(100, Math.round((paid / c.totalValue) * 100));
                      const done = c.paymentStatus === "paid_full";
                      return (
                        <div className="mb-3">
                          <div className="flex justify-between text-[10px] mb-1" style={{ color: "var(--fc-text-400)" }}>
                            <span>Pago {fmt(paid)}</span>
                            <span className="font-semibold">{pct}%</span>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--fc-bg)" }}>
                            <div className="h-full rounded-full transition-all duration-700"
                              style={{ width: `${pct}%`, background: done ? "#16A34A" : pct > 0 ? "var(--fc-primary)" : "#F59E0B" }} />
                          </div>
                        </div>
                      );
                    })()}

                    {/* Cobrar no WhatsApp */}
                    {!isCancelled && c.paymentStatus !== "paid_full" && c.remainingValue > 0 && clientMap[c.clientId]?.phone && (
                      <a
                        href={waLink(clientMap[c.clientId].phone, cobrancaMsg(clientMap[c.clientId]?.name || "", c.remainingValue, pixKey))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold text-white transition-colors"
                        style={{ background: "#22A24D" }}
                      >
                        <MessageCircle size={15} /> Cobrar no WhatsApp
                      </a>
                    )}
                  </div>

                  <div className="flex border-t border-border">
                    <button
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-medium text-muted-foreground hover:bg-muted/50 transition-colors"
                      onClick={() => setDetailId(c.id)}
                    >
                      <Eye size={15} /> Detalhes
                    </button>
                    {!isCancelled && (
                      <button
                        className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-medium text-muted-foreground hover:bg-muted/50 transition-colors border-l border-border"
                        onClick={() => openEdit(c)}
                      >
                        <Pencil size={15} /> Editar
                      </button>
                    )}
                    <button
                      className="flex items-center justify-center gap-1.5 px-4 py-3 text-sm font-medium text-destructive hover:bg-destructive/5 transition-colors border-l border-border"
                      onClick={() => setDeleteTarget(c)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </motion.div>
              );
            })
          )}
        </motion.div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="table-premium">
            <thead>
              <tr>
                <th>Cliente</th>
                <th className="hidden sm:table-cell">Data</th>
                <th className="hidden lg:table-cell text-right">Valor</th>
                <th>Contrato</th>
                <th className="hidden md:table-cell">Pagamento</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i}><td colSpan={6} className="!py-3"><Skeleton className="h-6 w-full rounded" /></td></tr>
                ))
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="!py-0">
                  <EmptyState
                    icon={FileText}
                    title={search ? "Nenhum contrato encontrado" : "Nenhum contrato ainda"}
                    description={search ? "Tente outro termo de busca." : "Crie seu primeiro contrato para começar."}
                    action={search ? undefined : { label: "Novo contrato", onClick: openNew, icon: Plus }}
                  />
                </td></tr>
              ) : (
                filtered.map((c) => {
                  const isCancelled = c.status === "cancelled" || c.status === "expired";
                  return (
                  <tr key={c.id} className={isCancelled ? "opacity-50" : ""}>
                    <td>
                      <div>
                        <p className="font-semibold text-sm">{clientMap[c.clientId]?.name || "—"}</p>
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs text-muted-foreground">{c.eventType}</p>
                          <AttributionBadge origin={c.source} utmSource={c.utmSource} utmCampaign={c.utmCampaign} utmMedium={c.utmMedium} metaAdId={c.metaAdId} metaAdsetId={c.metaAdsetId} metaCampaignId={c.metaCampaignId} compact />
                        </div>
                         {c.visitId && <p className="text-[10px] text-muted-foreground mt-0.5">📋 Veio de visita</p>}
                      </div>
                    </td>
                    <td className="hidden sm:table-cell text-muted-foreground tabular-nums text-sm">{formatDateBR(c.eventDate)}{c.eventDateEnd && ` – ${formatDateBR(c.eventDateEnd)}`}</td>
                    <td className="hidden lg:table-cell text-right font-semibold tabular-nums text-sm">
                      {isCancelled ? (
                        <span className="text-muted-foreground line-through">{fmt(c.totalValue)}</span>
                      ) : (() => {
                        const paid = Math.max(0, c.totalValue - c.remainingValue);
                        const pct = c.totalValue > 0 ? Math.min(100, Math.round((paid / c.totalValue) * 100)) : 0;
                        const done = c.paymentStatus === "paid_full";
                        return (
                          <div className="inline-flex flex-col items-end gap-1 min-w-[110px]">
                            <span>{fmt(c.totalValue)}</span>
                            <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: "var(--fc-bg)" }}>
                              <div className="h-full rounded-full transition-all duration-700"
                                style={{ width: `${pct}%`, background: done ? "#16A34A" : pct > 0 ? "var(--fc-primary)" : "#F59E0B" }} />
                            </div>
                            <span className="text-[10px] font-medium" style={{ color: "var(--fc-text-400)" }}>{pct}% pago</span>
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <span className={`inline-flex items-center gap-1 border rounded-full px-2.5 py-0.5 text-[10px] font-medium ${CONTRACT_STATUS_COLORS[c.status] || ""}`} title="O status avança automaticamente conforme o contrato progride">
                        {CONTRACT_STATUS_LABELS[c.status] || c.status}
                      </span>
                    </td>
                    <td className="hidden md:table-cell">
                      <PaymentStatusSelect contractId={c.id} value={c.paymentStatus} isCancelled={isCancelled} onChanged={load} />
                    </td>
                    <td className="text-right">
                       <div className="flex items-center justify-end gap-1">
                         {!isCancelled && c.paymentStatus !== "paid_full" && c.remainingValue > 0 && clientMap[c.clientId]?.phone && (
                           <Button asChild variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-emerald-600 hover:text-emerald-600 hover:bg-emerald-50">
                             <a href={waLink(clientMap[c.clientId].phone, cobrancaMsg(clientMap[c.clientId]?.name || "", c.remainingValue, pixKey))} target="_blank" rel="noopener noreferrer" title="Cobrar no WhatsApp">
                               <MessageCircle size={14} />
                             </a>
                           </Button>
                         )}
                         <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={() => setDetailId(c.id)}>
                           <Eye size={14} />
                         </Button>
                         {!isCancelled && (
                           <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={() => openEdit(c)}>
                             <Pencil size={14} />
                           </Button>
                         )}
                         <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-destructive hover:text-destructive" onClick={() => setDeleteTarget(c)}>
                           <Trash2 size={14} />
                         </Button>
                       </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent hideClose className={isMobile ? "max-w-[100vw] w-full max-h-[92dvh] rounded-t-[28px] border-0 flex flex-col p-0" : "!block max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden"}>
          {isMobile && (
            <div className="shrink-0 flex items-center justify-between border-b border-border px-4" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)", paddingBottom: "12px" }}>
              <div>
                <h2 className="text-lg font-display font-semibold">{editing ? "Editar contrato" : "Novo contrato"}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{editing ? "Atualize as informações" : "Preencha os dados"}</p>
              </div>
            </div>
          )}
          {!isMobile && (
            <DialogHeader className="space-y-0">
              <div className="relative overflow-hidden rounded-2xl px-5 py-5 pr-14 flex items-center gap-3.5" style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 100%)" }}>
                <div className="absolute -right-10 -top-10 w-32 h-32 rounded-full pointer-events-none" style={{ background: "rgba(255,255,255,0.07)" }} />
                <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-xl text-white/85 hover:bg-white/15 transition-colors">
                  <Plus size={20} className="rotate-45" />
                </button>
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,0.18)" }}>
                  <FileText size={20} className="text-white" />
                </div>
                <div className="relative min-w-0">
                  <DialogTitle className="font-display text-xl text-white leading-tight">{editing ? "Editar contrato" : "Novo contrato"}</DialogTitle>
                  <p className="text-xs text-white/75 mt-1">{editing ? "Atualize as informações do contrato" : "Preencha os dados para criar um novo contrato"}</p>
                </div>
              </div>
            </DialogHeader>
          )}
          <div className={isMobile ? "flex-1 overflow-y-auto px-4 py-5" : ""}>
            <div className="grid gap-5">
            {/* Step 1: Client & Event */}
            <div className="space-y-4">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Cliente e evento</p>
              <div className="grid gap-1.5">
                <FieldLabel required>Cliente</FieldLabel>
                <Popover open={clientSearchOpen} onOpenChange={setClientSearchOpen}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" aria-expanded={clientSearchOpen} className={cn("w-full justify-between rounded-lg font-normal", errors.clientId && "border-red-500")}>
                      {form.clientId ? clients.find(c => c.id === form.clientId)?.name || "Selecione" : "Selecione um cliente"}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Buscar cliente..." />
                      <CommandList>
                        <CommandEmpty>Nenhum cliente encontrado.</CommandEmpty>
                        <CommandGroup>
                          {clients.map((c) => (
                            <CommandItem
                              key={c.id}
                              value={c.name}
                            onSelect={() => {
                                set("clientId", c.id);
                                setSelectedClientOrigin(c.utmSource || "");
                                setFieldError("clientId", "");
                                if (!editing) autoFillFromClient(c.id);
                                setClientSearchOpen(false);
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", form.clientId === c.id ? "opacity-100" : "opacity-0")} />
                              {c.name}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                <FieldError message={errors.clientId} />
              </div>
              {/* Read-only origin */}
              <div className="grid gap-1.5">
                <FieldLabel>Origem do Lead</FieldLabel>
                <div className="h-10 flex items-center px-3 rounded-lg border border-border bg-muted/50 text-sm">
                  {(editing ? (contracts.find(c => c.id === editing.id)?.source || "") : selectedClientOrigin) || "Não definido"}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <FieldLabel>Tipo de evento</FieldLabel>
                <Select value={form.eventType} onValueChange={(v) => set("eventType", v)}>
                  <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>{EVENT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <FieldLabel>Tipo de locação</FieldLabel>
                <Select value={form.rentalType} onValueChange={(v) => {
                  set("rentalType", v);
                  if (v === "Locação (1 dia)") { set("eventDateEnd", ""); setFieldError("eventDateEnd", ""); }
                }}>
                  <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>{RENTAL_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <FieldLabel required>{form.rentalType === "Locação (2 dias)" ? "Data início" : "Data do evento"}</FieldLabel>
                <DateInput
                  value={form.eventDate}
                  onChange={(v) => { set("eventDate", v); setFieldError("eventDate", validateField("eventDate", v)); }}
                  onBlur={() => setFieldError("eventDate", validateField("eventDate", form.eventDate))}
                  hasError={!!errors.eventDate}
                />
                <FieldError message={errors.eventDate} />
              </div>
              {form.rentalType === "Locação (2 dias)" && (
                <div className="grid gap-1.5">
                  <FieldLabel required>Data fim</FieldLabel>
                  <DateInput
                    value={form.eventDateEnd}
                    onChange={(v) => { set("eventDateEnd", v); setFieldError("eventDateEnd", validateField("eventDateEnd", v)); }}
                    onBlur={() => setFieldError("eventDateEnd", validateField("eventDateEnd", form.eventDateEnd))}
                    min={form.eventDate || undefined}
                    hasError={!!errors.eventDateEnd}
                  />
                  <FieldError message={errors.eventDateEnd} />
                </div>
              )}
              <div className="grid gap-1.5">
                <FieldLabel>Horário do evento (opcional)</FieldLabel>
                <Select value={form.eventTime} onValueChange={(v) => { set("eventTime", v); setFieldError("eventTime", validateField("eventTime", v)); }}>
                  <SelectTrigger className={cn("rounded-lg", errors.eventTime && "border-red-500")}><SelectValue placeholder="Selecione o horário" /></SelectTrigger>
                  <SelectContent>{EVENT_TIME_SLOTS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
                <FieldError message={errors.eventTime} />
              </div>
              <div className="grid gap-1.5">
                <FieldLabel>Hora extra opcional</FieldLabel>
                <Select
                  value={String(form.extraHours || 0)}
                  onValueChange={(v) => {
                    const hours = Number(v);
                    setForm((prev) => ({
                      ...prev,
                      extraHours: hours,
                      extraHoursPosition: hours > 0 ? prev.extraHoursPosition || "after" : "after",
                    }));
                  }}
                >
                  <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>{EXTRA_HOURS_OPTIONS.map((opt) => <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {(form.extraHours || 0) > 0 && (
                <div className="grid gap-1.5">
                  <FieldLabel>Aplicar hora extra</FieldLabel>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={form.extraHoursPosition === "before" ? "default" : "outline"}
                      className="rounded-lg"
                      onClick={() => set("extraHoursPosition", "before")}
                    >
                      No início
                    </Button>
                    <Button
                      type="button"
                      variant={form.extraHoursPosition === "after" ? "default" : "outline"}
                      className="rounded-lg"
                      onClick={() => set("extraHoursPosition", "after")}
                    >
                      No final
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Essa hora extra entra no contrato e amplia o horário no Google Agenda.
                  </p>
                </div>
              )}
              <div className="grid gap-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Convidados</Label>
                <NumericInput value={form.guestCount} onChange={(v) => set("guestCount", v)} placeholder="Nº de convidados" />
              </div>
              </div>
            </div>

            {/* Step 2: Values */}
            <div className="space-y-4 rounded-xl border border-border bg-secondary/30 p-4">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Valores</p>
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Valor total</Label>
                  <CurrencyInput value={form.totalValue} onChange={(v) => set("totalValue", v)} placeholder="R$ 0,00" />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Sinal</Label>
                  <PercentInput value={form.depositPercent} onChange={(v) => set("depositPercent", v)} placeholder="30%" />
                </div>
              </div>
              {/* Gás do fogão industrial: ligar soma R$ 40 ao total; desligar tira. */}
              <label className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 cursor-pointer">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600"><Flame size={16} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-foreground">Gás do fogão industrial</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {(form.gasFee || 0) > 0 ? `Incluído: ${fmt(form.gasFee)} já somados ao valor total` : `Ligue para somar ${fmt(GAS_FEE)} ao valor total`}
                  </span>
                </span>
                <Switch
                  checked={(form.gasFee || 0) > 0}
                  onCheckedChange={(on) => setForm((prev) => ({
                    ...prev,
                    gasFee: on ? GAS_FEE : 0,
                    totalValue: Math.max(0, Number(prev.totalValue || 0) + (on ? GAS_FEE : -(prev.gasFee || 0))),
                  }))}
                />
              </label>
              {form.totalValue > 0 && (
                <div className="text-xs text-muted-foreground bg-card rounded-lg p-3 space-y-1 border border-border">
                  <p>Sinal: <span className="font-semibold text-foreground">{fmt(depositValue)}</span></p>
                  <p>Restante: <span className="font-semibold text-foreground">{fmt(form.totalValue - depositValue)}</span></p>
                </div>
              )}

              {/* Cupom / indicação — só na criação */}
              {!editing && (
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Cupom / indicação (opcional)</Label>
                  <div className="flex gap-2">
                    <Input
                      value={couponCode}
                      onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponApplied(null); }}
                      onBlur={applyCoupon}
                      placeholder="Código do cupom"
                      className="rounded-lg uppercase h-9"
                    />
                    <Button type="button" variant="outline" onClick={applyCoupon} disabled={couponChecking} className="rounded-lg h-9 shrink-0">
                      {couponChecking ? "..." : "Aplicar"}
                    </Button>
                  </div>
                  {couponApplied && couponDiscount > 0 && (
                    <div className="text-xs rounded-lg p-2.5 mt-1 flex items-center justify-between" style={{ background: "var(--fc-green-bg)", color: "var(--fc-green-dk)" }}>
                      <span className="font-semibold">Cupom {couponApplied.code}: −{fmt(couponDiscount)}</span>
                      <span className="font-bold">Total: {fmt(Math.max(0, form.totalValue - couponDiscount))}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Crédito de indicação (locação futura) — só na criação */}
              {!editing && (
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Crédito de indicação (opcional)</Label>
                  <div className="flex gap-2">
                    <Input value={creditReferrer} onChange={(e) => { setCreditReferrer(e.target.value); setCreditAvail(null); }} onBlur={checkCredit} placeholder="Nome do indicador" className="rounded-lg h-9" />
                    <Button type="button" variant="outline" onClick={checkCredit} disabled={creditChecking} className="rounded-lg h-9 shrink-0">{creditChecking ? "..." : "Buscar"}</Button>
                  </div>
                  {creditAvail !== null && (creditAvail > 0 ? (
                    <div className="space-y-1.5 mt-1">
                      <div className="flex items-center gap-2">
                        <Input value={creditApply} onChange={(e) => setCreditApply(e.target.value)} inputMode="decimal" className="rounded-lg h-9" placeholder="Valor a aplicar" />
                        <span className="text-[11px] text-muted-foreground shrink-0">máx {fmt(creditMax)}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">Disponível: {fmt(creditAvail)} · limite 50% da locação, abatido do valor a pagar.</p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground mt-1">Nenhum crédito disponível para esse indicador.</p>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Status */}
            <div className="space-y-4">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Status</p>
              <div className="grid gap-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Status do contrato</Label>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1 border rounded-full px-2.5 py-0.5 text-[11px] font-medium ${CONTRACT_STATUS_COLORS[form.status] || ""}`}>
                    {CONTRACT_STATUS_LABELS[form.status] || form.status}
                  </span>
                  <span className="text-[11px] text-muted-foreground">Atualizado automaticamente conforme o contrato avança (assinatura, sinal, etc.).</span>
                </div>
              </div>
              {editing && form.status !== "cancelled" && (
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Status de pagamento</Label>
                  <Select value={form.paymentStatus} onValueChange={(v) => set("paymentStatus", v)}>
                    <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                  {form.paymentStatus === "deposit_paid" && (
                    <p className="text-[11px] text-muted-foreground">O sinal ({form.depositPercent}%) será registrado automaticamente como entrada financeira.</p>
                  )}
                  {form.paymentStatus === "paid_full" && (
                    <p className="text-[11px] text-muted-foreground">O valor restante será registrado automaticamente como entrada financeira.</p>
                  )}
                </div>
              )}
            </div>
            </div>
          </div>
          {isMobile ? (
            <div className="shrink-0 flex flex-col gap-2 px-4 pt-3 border-t border-border bg-background" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>
              <Button onClick={handleSave} className="h-12 w-full font-semibold rounded-lg">{editing ? "Salvar contrato" : "Criar contrato"}</Button>
              <Button variant="outline" className="h-12 w-full rounded-lg" onClick={() => setOpen(false)}>Cancelar</Button>
            </div>
          ) : (
            <Button onClick={handleSave} className="mt-1 rounded-lg h-10">{editing ? "Salvar contrato" : "Criar contrato"}</Button>
          )}
        </DialogContent>
      </Dialog>

      {detailId && <ContractDetailModal contractId={detailId} onClose={() => { setDetailId(null); load(); }} onEdit={() => { const c = contracts.find(x => x.id === detailId); if (c) openEdit(c); }} />}

      {autoGenerateContract && autoGenerateClient && (
        <GenerateContractModal
          contract={autoGenerateContract}
          client={autoGenerateClient}
          open={!!autoGenerateContract}
          autoGenerate
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              setAutoGenerateContract(null);
              setAutoGenerateClient(null);
            }
          }}
          onGenerated={() => {
            load();
            triggerGoogleSync(autoGenerateContract.id);
          }}
        />
      )}

      <ImportContractModal open={importOpen} onOpenChange={setImportOpen} onImported={load} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">Excluir contrato definitivamente</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <p>Esta ação é <strong>irreversível</strong>. Serão removidos permanentemente:</p>
              <ul className="list-disc pl-5 text-sm space-y-1">
                <li>O contrato e todos os dados associados</li>
                <li>Pagamentos vinculados</li>
                <li>Documentos anexados</li>
                <li>Registros de assinatura e auditoria</li>
              </ul>
              <p className="text-destructive font-medium">Tem certeza que deseja excluir este contrato?</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await deleteContract(deleteTarget.id);
                  toast.success("Contrato excluído definitivamente");
                  setDeleteTarget(null);
                  await load();
                } catch (e: any) {
                  toast.error(getSafeErrorMessage(e));
                }
              }}
            >
              Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
