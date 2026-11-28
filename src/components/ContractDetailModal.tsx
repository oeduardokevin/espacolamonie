import { useEffect, useState, useRef, lazy, Suspense } from "react";
import { formatDateBR, todayLocalStr } from "@/lib/dateUtils";
import { CurrencyInput } from "@/components/CurrencyInput";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { TabBar } from "@/components/ui/TabBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import { CalendarDays, Users, DollarSign, FileText, Plus, AlertTriangle, Upload, Trash2, Download, FileOutput, ShieldCheck, Monitor, Smartphone, Globe, Hash, Clock, Pencil, X, Receipt, Link, Copy, ExternalLink, CheckCircle, Key, ClipboardCheck, RefreshCw } from "lucide-react";
import ReservationCountdown from "@/components/ReservationCountdown";
import ImportReceiptModal from "@/components/ImportReceiptModal";
import { AttributionBadge } from "@/components/AttributionBadge";
import GenerateContractModal from "@/components/GenerateContractModal";
import KeyDeliveryModal from "@/components/KeyDeliveryModal";
import EventCheckoutModal from "@/components/EventCheckoutModal";
import ContractTimeline from "@/components/ContractTimeline";
import ShareLinkCard from "@/components/ShareLinkCard";
import { supabase } from "@/integrations/supabase/client";
import { deleteGoogleEvent, triggerGoogleSync } from "@/lib/googleSync";
import {
  getContracts, getClients, getPayments, getDocuments, addPayment, addContract, updateContract,
  addDocument, deleteDocument, getDocumentSignedUrl,
} from "@/data/store";
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUS_COLORS, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_COLORS } from "@/types";
import type { Contract, Client, Payment, Document } from "@/types";
import { useIsMobile } from "@/hooks/use-mobile";
import { docLabel } from "@/lib/document";

interface Props { contractId: string; onClose: () => void; onEdit?: () => void; }

interface AuditLog {
  id: string;
  contract_id: string;
  client_name: string;
  client_cpf: string | null;
  signed_file_name: string;
  signature_type: string;
  signed_at: string;
  read_confirmed: boolean;
  signer_ip: string | null;
  device_type: string | null;
  operating_system: string | null;
  browser: string | null;
  user_agent: string | null;
  pdf_hash: string | null;
  contract_version: number;
  created_at: string;
}

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function ContractDetailModal({ contractId, onClose, onEdit }: Props) {
  const [contractTab, setContractTab] = useState("details");
  const [contract, setContract] = useState<Contract | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [docs, setDocs] = useState<Document[]>([]);
  const [payForm, setPayForm] = useState({ amount: 0, date: todayLocalStr(), description: "", tag: "none" as "none" | "sinal" | "restante" });
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState<string>("outro");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleDateEnd, setRescheduleDateEnd] = useState("");
  const [rescheduleSaving, setRescheduleSaving] = useState(false);
  const [autoGenerateTarget, setAutoGenerateTarget] = useState<Contract | null>(null);
  const [keyDeliveryOpen, setKeyDeliveryOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [existingCheckout, setExistingCheckout] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [signingLink, setSigningLink] = useState<string | null>(null);
  const [isContractSigned, setIsContractSigned] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const isMobile = useIsMobile();

  // Payment selection state
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<Set<string>>(new Set());
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [paymentIdsToDelete, setPaymentIdsToDelete] = useState<string[]>([]);

  const load = async () => {
    try {
      const [allContracts, allClients, allPayments, allDocs] = await Promise.all([
        getContracts(), getClients(), getPayments(), getDocuments(),
      ]);
      const c = allContracts.find((c) => c.id === contractId);
      setContract(c || null);
      if (c) {
        setClient(allClients.find((cl) => cl.id === c.clientId) || null);
        setPayments(allPayments.filter((p) => p.contractId === contractId));
        setDocs(allDocs.filter((d) => d.contractId === contractId));
      }

      // Load audit logs
      const { data: logs } = await supabase
        .from("signature_audit_logs")
        .select("*")
        .eq("contract_id", contractId)
        .order("created_at", { ascending: false });
      setAuditLogs((logs as AuditLog[]) || []);

      // Load signing link (or contract view link if already signed)
      const { data: sigData } = await (supabase
        .from("contract_signatures")
        .select("slug, token, status, signed_at") as any)
        .eq("contract_id", contractId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (sigData?.slug) {
        const isSigned = sigData.status === "signed" || !!sigData.signed_at;
        const path = isSigned ? "contrato" : "assinar";
        setSigningLink(`${window.location.origin}/${path}/${sigData.slug}`);
        setIsContractSigned(isSigned);
      } else {
        setSigningLink(null);
        setIsContractSigned(false);
      }

      // Load existing checkout
      const { data: checkoutData } = await supabase
        .from("event_checkouts")
        .select("*")
        .eq("contract_id", contractId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      setExistingCheckout(checkoutData);
    } catch {}
  };
  useEffect(() => { load(); }, [contractId]);

  if (!contract) return null;

  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const isExpired = contract.status === "expired";
  const isInactive = contract.status === "cancelled" || isExpired;
  // Reserva vencida (24h passaram) mesmo que o status ainda não seja "expired".
  const reservationExpired =
    !!contract.reservedUntil &&
    new Date(contract.reservedUntil).getTime() < Date.now() &&
    contract.status !== "signed" &&
    contract.status !== "confirmed" &&
    contract.paymentStatus !== "paid_full";

  const handleAddPayment = async () => {
    if (payForm.amount <= 0) { toast.error("Informe o valor do pagamento"); return; }
    const desc = payForm.tag === "sinal"
      ? (payForm.description || "Sinal pago manualmente")
      : payForm.tag === "restante"
        ? (payForm.description || "Pagamento do restante")
        : payForm.description;
    try {
      await addPayment({ ...payForm, description: desc, contractId });
      toast.success("Pagamento registrado com sucesso");
      setPayForm({ amount: 0, date: todayLocalStr(), description: "", tag: "none" });
      await load();
      triggerGoogleSync(contractId);
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const handleTagChange = (tag: string) => {
    const t = tag as "none" | "sinal" | "restante";
    if (t === "sinal" && contract) {
      setPayForm((p) => ({ ...p, tag: t, amount: contract.depositValue, description: "Sinal pago manualmente" }));
    } else if (t === "restante" && contract) {
      setPayForm((p) => ({ ...p, tag: t, amount: contract.remainingValue, description: "Pagamento do restante" }));
    } else {
      setPayForm((p) => ({ ...p, tag: t }));
    }
  };

  // Payment selection helpers
  const allSelected = payments.length > 0 && selectedPaymentIds.size === payments.length;
  const someSelected = selectedPaymentIds.size > 0 && selectedPaymentIds.size < payments.length;

  const togglePayment = (id: string) => {
    setSelectedPaymentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedPaymentIds(new Set());
    } else {
      setSelectedPaymentIds(new Set(payments.map((p) => p.id)));
    }
  };

  const requestDeletePayments = (ids: string[]) => {
    setPaymentIdsToDelete(ids);
    setDeleteConfirmOpen(true);
  };

  const confirmDeletePayments = async () => {
    setDeleteConfirmOpen(false);
    try {
      for (const id of paymentIdsToDelete) {
        await supabase.from("payments").delete().eq("id", id);
      }
      // remaining_value/payment_status do contrato são recalculados pelo gatilho
      // tg_recalc_contract_payment (dispara no DELETE de pagamentos) — fonte única.
      setSelectedPaymentIds(new Set());
      toast.success(
        paymentIdsToDelete.length === 1
          ? "Pagamento excluído com sucesso"
          : `${paymentIdsToDelete.length} pagamentos excluídos com sucesso`
      );
      await load();
      triggerGoogleSync(contractId);
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    }
  };

  const handleCancel = async () => {
    try {
      await updateContract(contractId, { status: "cancelled", cancelledAt: new Date().toISOString(), cancelledBy: "Administrador" });
      await deleteGoogleEvent(contractId);
      toast.success("Contrato cancelado"); await load();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const handleReopenReservation = async () => {
    if (!contract || !client) return;
    if (!confirm("Renovar este contrato? Serão liberadas mais 24 horas para o cliente assinar novamente e pagar o sinal.")) return;
    try {
      const reservedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await supabase
        .from("contracts")
        .update({
          status: "awaiting_signature",
          payment_status: "pending",
          remaining_value: contract.totalValue,
          reserved_until: reservedUntil,
          cancelled_at: null,
          cancelled_by: null,
          google_event_id: null,
        } as any)
        .eq("id", contract.id);

      // Libera a assinatura novamente: reabre o registro de assinatura existente
      // (limpa assinatura/data) para o MESMO link voltar a valer.
      try {
        await (supabase.from("contract_signatures") as any)
          .update({ status: "sent", signed_at: null, signed_ip: null })
          .eq("contract_id", contract.id);
      } catch {}

      triggerGoogleSync(contract.id);
      toast.success("Contrato renovado! Mais 24 horas para assinatura e pagamento do sinal.");
      await load();

      // Garante um link de assinatura válido (gera um novo se ainda não houver).
      if (!signingLink) {
        setAutoGenerateTarget({
          ...contract,
          status: "awaiting_signature",
          paymentStatus: "pending",
          remainingValue: contract.totalValue,
          reservedUntil,
        });
      }
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    }
  };

  const openReschedule = () => {
    setRescheduleDate("");
    setRescheduleDateEnd("");
    setRescheduleOpen(true);
  };

  const dateRangesOverlap = (startA: string, endA: string, startB: string, endB: string) => {
    return startA <= endB && startB <= endA;
  };

  const handleReschedule = async () => {
    if (!contract || !client) return;
    if (!rescheduleDate) {
      toast.error("Informe a nova data do evento");
      return;
    }
    if (contract.rentalType === "Locação (2 dias)" && !rescheduleDateEnd) {
      toast.error("Informe a data final da nova locação");
      return;
    }

    setRescheduleSaving(true);
    try {
      const allContracts = await getContracts();
      const newStart = rescheduleDate;
      const newEnd = contract.rentalType === "Locação (2 dias)" ? rescheduleDateEnd : rescheduleDate;
      const conflict = allContracts.find((item) => {
        if (item.id === contract.id || item.status === "cancelled" || item.status === "expired") return false;
        const itemStart = item.eventDate;
        const itemEnd = item.rentalType === "Locação (2 dias)" && item.eventDateEnd ? item.eventDateEnd : item.eventDate;
        return dateRangesOverlap(newStart, newEnd, itemStart, itemEnd);
      });
      if (conflict) {
        toast.error(`Data indisponível. Já existe outro contrato em ${formatDateBR(conflict.eventDate)}.`);
        return;
      }

      const { data: existingPayments } = await supabase
        .from("payments")
        .select("*")
        .eq("contract_id", contract.id);
      const paidTotal = (existingPayments || []).reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0);

      try {
        await deleteGoogleEvent(contract.id);
      } catch {
        toast.warning("Não consegui remover o evento antigo do Google Agenda, mas vou continuar o reagendamento no CRM.");
      }

      const newContract = await addContract({
        clientId: contract.clientId,
        visitId: contract.visitId || undefined,
        source: contract.source || client.utmSource || "Orgânico",
        eventType: contract.eventType,
        eventDate: rescheduleDate,
        eventDateEnd: contract.rentalType === "Locação (2 dias)" ? rescheduleDateEnd : "",
        rentalType: contract.rentalType,
        eventTime: contract.eventTime,
        extraHours: contract.extraHours || 0,
        extraHoursPosition: contract.extraHoursPosition || "after",
        guestCount: contract.guestCount,
        totalValue: contract.totalValue,
        depositPercent: contract.depositPercent,
        status: "awaiting_documents",
        paymentStatus: "pending",
      });

      if ((existingPayments || []).length > 0) {
        await supabase
          .from("payments")
          .update({ contract_id: newContract.id } as any)
          .eq("contract_id", contract.id);
      }

      const remainingValue = Math.max(0, contract.totalValue - paidTotal);
      const paymentStatus = paidTotal >= contract.totalValue
        ? "paid_full"
        : paidTotal > 0
          ? "deposit_paid"
          : "pending";

      await supabase
        .from("contracts")
        .update({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          cancelled_by: "Reagendamento",
          remaining_value: 0,
          payment_status: "pending",
          google_event_id: null,
        } as any)
        .eq("id", contract.id);

      await supabase
        .from("contracts")
        .update({
          remaining_value: remainingValue,
          payment_status: paymentStatus,
        } as any)
        .eq("id", newContract.id);

      const hydratedNewContract: Contract = {
        ...newContract,
        remainingValue,
        paymentStatus: paymentStatus as Contract["paymentStatus"],
      };

      setRescheduleOpen(false);
      setAutoGenerateTarget(hydratedNewContract);
      triggerGoogleSync(newContract.id);
      toast.success("Contrato reagendado. Estou gerando o novo link de assinatura.");
      await load();
    } catch (e: any) {
      toast.error(getSafeErrorMessage(e));
    } finally {
      setRescheduleSaving(false);
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await addDocument({ contractId, name: file.name, type: docType, file });
      toast.success("Documento enviado com sucesso");
      setDocType("outro");
      await load();
    } catch (err: any) {
      toast.error(getSafeErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteDoc = async (doc: Document) => {
    try {
      await deleteDocument(doc.id, doc.fileName);
      toast.success("Documento removido");
      await load();
    } catch (err: any) { toast.error(getSafeErrorMessage(err)); }
  };

  const handleDownloadDoc = async (doc: Document) => {
    const toastId = toast.loading("Baixando documento...");
    try {
      // Documentos enviados na reserva pública ficam no bucket reserva-docs.
      const bucket = ["identidade", "comprovante_endereco"].includes((doc as any).type)
        ? "reserva-docs" : "documents";
      // Try signed URL approach first (works better on mobile)
      const { data: signedData, error: signedError } = await supabase.storage
        .from(bucket)
        .createSignedUrl(doc.fileName, 300);
      
      if (signedError) throw signedError;
      if (!signedData?.signedUrl) throw new Error("URL não gerada");
      
      // Use window.open with signed URL - most reliable on mobile
      const downloadUrl = signedData.signedUrl;
      
      // For mobile: open in new tab which triggers native download
      const link = window.document.createElement("a");
      link.href = downloadUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("download", doc.name || doc.fileName.split("/").pop() || "documento");
      link.style.display = "none";
      window.document.body.appendChild(link);
      
      // Use setTimeout to escape dialog event context
      setTimeout(() => {
        link.click();
        setTimeout(() => {
          window.document.body.removeChild(link);
        }, 100);
      }, 0);
      
      toast.success("Download iniciado!", { id: toastId });
    } catch (err: any) {
      toast.error("Erro ao baixar: " + getSafeErrorMessage(err), { id: toastId });
    }
  };

  const docStatus = docs.length === 0 ? "Nenhum documento" : docs.length < 3 ? "Documentos pendentes" : "Documentos completos";
  const docStatusColor = docs.length === 0 ? "text-danger" : docs.length < 3 ? "text-warning" : "text-success";

  return (
    <Dialog open={true} onOpenChange={() => onClose()}>
      <DialogContent
        hideClose
        className={isMobile
          ? "max-w-[100vw] w-full max-h-[94dvh] rounded-t-[28px] p-0 flex flex-col border-0"
          // No desktop o modal usava a mesma coluna estreita do celular: numa tela
          // larga virava uma tira de 672px com tudo empilhado e muito rolar.
          // Os prefixos sm: são obrigatórios: a base do DialogContent define
          // sm:max-w-lg, sm:max-h e sm:p-7, que venceriam classes sem prefixo.
          : "sm:max-w-5xl w-[92vw] sm:max-h-[88vh] p-0 sm:p-0 flex flex-col overflow-hidden"}
      >
        <DialogTitle className="sr-only">Detalhes do contrato — {client?.name || ""}</DialogTitle>
        {/* ── HERO ── */}
        <div className="shrink-0 relative overflow-hidden" style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 100%)", paddingTop: isMobile ? "var(--safe-top)" : undefined }}>
          <div className="absolute -right-12 -top-12 w-44 h-44 rounded-full" style={{ background: "rgba(255,255,255,0.07)" }} />
          <div className="absolute right-6 top-16 w-24 h-24 rounded-full" style={{ background: "rgba(255,255,255,0.05)" }} />
          <div className="relative px-5 sm:px-6 pt-5 pb-5">
            <div className="flex items-center gap-3 pr-9">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,0.18)" }}>
                <FileText size={20} className="text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">{client?.name || "Contrato"}</h2>
                <p className="text-[12px] text-white/70 truncate">{contract.eventType} · {formatDateBR(contract.eventDate)}</p>
              </div>
              <span className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold bg-white/20 text-white whitespace-nowrap">{CONTRACT_STATUS_LABELS[contract.status]}</span>
            </div>
            <p className="text-[30px] sm:text-[34px] font-black text-white mt-3 leading-none tabular-nums" style={{ letterSpacing: "-1px" }}>{fmt(contract.totalValue)}</p>
          </div>
        </div>

        <div className={isMobile ? "flex-1 overflow-y-auto px-4 pb-40 pt-4 space-y-4" : "flex-1 overflow-y-auto overflow-x-hidden px-6 pb-6 pt-5 space-y-4"}>
          {isInactive && (
            <div className="flex items-center gap-2.5 rounded-md border border-danger/20 bg-danger/5 p-3 text-sm">
              <AlertTriangle size={15} className="text-danger shrink-0" />
              <div>
                <span className="font-medium text-danger">{isExpired ? "Reserva expirada automaticamente" : "Evento cancelado"}</span>
                {contract.cancelledAt && (
                  <span className="ml-2 text-muted-foreground text-xs">
                    em {new Date(contract.cancelledAt).toLocaleString("pt-BR")}
                    {contract.cancelledBy && ` por ${contract.cancelledBy}`}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Duas colunas no desktop: resumo à esquerda, abas à direita. */}
          <div className={isMobile
            ? "space-y-4"
            // Duas colunas só a partir de 1024px: entre 768 e 1023 elas ficariam
            // estreitas demais (360 + 320), pior que empilhado.
            : "space-y-4 lg:grid lg:space-y-0 lg:grid-cols-[minmax(300px,360px)_1fr] lg:items-start lg:gap-6"}>
          <aside className="space-y-4 min-w-0">

          {/* Reservation countdown */}
          {!isInactive && contract.status !== "confirmed" && contract.reservedUntil && (
            <div>
              <ReservationCountdown
                reservedUntil={contract.reservedUntil}
                isGuaranteed={contract.status === "signed" && contract.paymentStatus !== "pending"}
                variant="banner"
              />
            </div>
          )}

          {/* Payment summary */}
          {!isInactive && contract.totalValue > 0 && (() => {
            const paid = Math.max(0, totalPaid);
            const pct = Math.min(100, Math.round((paid / contract.totalValue) * 100));
            const done = contract.paymentStatus === "paid_full";
            return (
              <div className="rounded-2xl border p-4" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
                <div className="flex items-end justify-between gap-2 mb-2.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--fc-text-400)" }}>Pagamento</p>
                    <p className="text-lg font-black tabular-nums" style={{ color: done ? "#16a34a" : "var(--fc-text-900)" }}>{pct}% pago</p>
                  </div>
                  <p className="text-xs sm:text-sm font-bold tabular-nums shrink-0 text-right" style={{ color: "var(--fc-text-500)" }}>{fmt(paid)} <span className="font-medium" style={{ color: "var(--fc-text-300)" }}>/ {fmt(contract.totalValue)}</span></p>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden mb-3" style={{ background: "var(--fc-bg)" }}>
                  <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: done ? "#16a34a" : pct > 0 ? "var(--fc-primary)" : "#f59e0b" }} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Sinal", value: fmt(contract.depositValue), color: "#16a34a", bg: "#f0fdf4" },
                    { label: "Pago", value: fmt(paid), color: "var(--fc-primary)", bg: "var(--fc-primary-lt)" },
                    { label: "Restante", value: fmt(contract.remainingValue), color: "#d97706", bg: "#fffaeb" },
                  ].map((b) => (
                    <div key={b.label} className="rounded-xl px-2.5 py-2 text-center" style={{ background: b.bg }}>
                      <p className="text-[9px] uppercase font-bold tracking-wider" style={{ color: "var(--fc-text-400)" }}>{b.label}</p>
                      <p className="text-[13px] font-black tabular-nums" style={{ color: b.color }}>{b.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Etapas do contrato */}
          <div className="rounded-2xl border p-4 mt-3" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
            <ContractTimeline contract={contract} docs={docs} payments={payments} />
          </div>

          </aside>

          <section className="min-w-0">
          <div className={isMobile ? "mt-3" : ""}>
            <TabBar
              tabs={[
                { id: "details",   label: isMobile ? "Evento"    : "Evento",       Icon: CalendarDays },
                { id: "payments",  label: isMobile ? "Pagtos"    : "Pagamentos",   Icon: DollarSign },
                { id: "documents", label: isMobile ? "Docs"      : "Documentos",   Icon: FileText },
                { id: "history",   label: "Histórico",                              Icon: Clock },
                { id: "audit",     label: isMobile ? "Jurídico"  : "Log Jurídico", Icon: ShieldCheck },
              ]}
              active={contractTab}
              onChange={setContractTab}
            />

            {contractTab === "details" && <div className="space-y-4 pt-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <InfoRow icon={Users} label="Cliente" value={client?.name || "—"} />
                <InfoRow icon={CalendarDays} label="Data" value={formatDateBR(contract.eventDate)} />
                <InfoRow icon={Clock} label="Horário" value={contract.eventTime || "—"} />
                {(contract.extraHours || 0) > 0 && (
                  <InfoRow
                    icon={Clock}
                    label="Hora extra"
                    value={`${contract.extraHours}h no ${contract.extraHoursPosition === "before" ? "início" : "final"} do evento`}
                  />
                )}
                <InfoRow icon={Users} label="Convidados" value={String(contract.guestCount)} />
                <InfoRow icon={FileText} label="Tipo de evento" value={contract.eventType} />
                <InfoRow icon={DollarSign} label="Sinal" value={`${contract.depositPercent}% = ${fmt(contract.depositValue)}`} />
                <InfoRow
                  icon={DollarSign}
                  label="Gás do fogão"
                  value={(contract.gasFee || 0) > 0 ? `Incluído · ${fmt(contract.gasFee || 0)}` : "Não incluído (edite o contrato para incluir)"}
                />
              </div>
              {(contract.source || contract.utmSource) && (
                <div className="flex items-center gap-2 rounded-xl border p-3" style={{ borderColor: "var(--fc-border)" }}>
                  <Globe size={14} className="text-muted-foreground shrink-0" />
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground shrink-0">Origem</span>
                  <AttributionBadge origin={contract.source} utmSource={contract.utmSource} utmCampaign={contract.utmCampaign} utmMedium={contract.utmMedium} metaAdId={contract.metaAdId} metaAdsetId={contract.metaAdsetId} metaCampaignId={contract.metaCampaignId} compact />
                </div>
              )}

              {/* Signing link */}
              {signingLink && (
                <ShareLinkCard
                  url={signingLink}
                  title={isContractSigned ? "Link de visualização do contrato" : "Link de assinatura do contrato"}
                  waText={isContractSigned
                    ? `Aqui está seu contrato do Espaço Lamoniê: ${signingLink}`
                    : `Olá ${client?.name || ""}! Segue o link para assinar seu contrato do Espaço Lamoniê: ${signingLink}`}
                />
              )}

              {/* Event status badge */}
              {existingCheckout && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20 p-3 mt-3 flex items-center gap-3">
                  <CheckCircle size={18} className="text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">✅ Evento Finalizado</p>
                    <p className="text-xs text-muted-foreground">
                      Saída: {new Date(existingCheckout.checkout_time).toLocaleString("pt-BR")}
                      {existingCheckout.delay_minutes > 0 && ` • Atraso: ${existingCheckout.delay_minutes} min`}
                      {existingCheckout.fine_amount > 0 && ` • Multa: R$ ${Number(existingCheckout.fine_amount).toFixed(2)}`}
                    </p>
                  </div>
                </div>
              )}

              {isExpired && (
                <div className={isMobile ? "flex flex-col gap-3 mt-4" : "flex flex-wrap gap-2 mt-4"}>
                  <Button size="sm" onClick={handleReopenReservation} className={`gap-1.5 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                    <RefreshCw size={isMobile ? 18 : 13} /> Renovar contrato (nova assinatura + 24h)
                  </Button>
                  <p className={`text-xs text-muted-foreground ${isMobile ? "" : "w-full"}`}>Libera novamente a assinatura e o pagamento do sinal, com novo prazo de 24 horas.</p>
                </div>
              )}

              {!isInactive && (
                <div className={isMobile ? "flex flex-col gap-3 mt-4" : "flex flex-wrap gap-2 mt-4"}>
                  {reservationExpired && (
                    <Button size="sm" onClick={handleReopenReservation} className={`gap-1.5 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                      <RefreshCw size={isMobile ? 18 : 13} /> Renovar contrato (nova assinatura + 24h)
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setGenerateOpen(true)} className={`gap-1.5 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                    <FileOutput size={isMobile ? 18 : 13} /> Gerar Contrato
                  </Button>
                  <Button variant="outline" size="sm" onClick={openReschedule} className={`gap-1.5 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                    <CalendarDays size={isMobile ? 18 : 13} /> Reagendar data
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setKeyDeliveryOpen(true)} className={`gap-1.5 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                    <Key size={isMobile ? 18 : 13} /> Termo de Chaves
                  </Button>
                  {!existingCheckout && (
                    <Button variant="outline" size="sm" onClick={() => setCheckoutOpen(true)} className={`gap-1.5 text-xs border-warning/50 text-warning hover:bg-warning/10 ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                      <ClipboardCheck size={isMobile ? 18 : 13} /> Finalizar Evento
                    </Button>
                  )}
                  <Button variant="destructive" size="sm" onClick={handleCancel} className={`text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                    Cancelar Contrato
                  </Button>
                </div>
              )}
            </div>}

            {contractTab === "payments" && <div className="space-y-4 pt-4">
              {/* Payment choice info */}
              {contract.paymentChoice === "pagar_depois" && (
                <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 space-y-1">
                  <p className="text-xs font-semibold text-warning flex items-center gap-1.5">
                    <AlertTriangle size={13} /> Cliente escolheu pagar depois
                  </p>
                  <div className="grid grid-cols-2 gap-1 text-xs">
                    <span className="text-muted-foreground">Método:</span>
                    <span className="font-medium">{contract.paymentMethodSelected === "pix" ? "PIX" : contract.paymentMethodSelected === "cartao" ? "Cartão" : contract.paymentMethodSelected || "—"}</span>
                    {contract.paymentDueDate && (
                      <>
                        <span className="text-muted-foreground">Data prometida:</span>
                        <span className="font-medium">{new Date(contract.paymentDueDate + "T12:00:00").toLocaleDateString("pt-BR")}</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">
                    Total pago: <span className="font-semibold text-foreground">{fmt(totalPaid)}</span> de {fmt(contract.totalValue)}
                  </p>
                  <span className={`text-[10px] font-medium rounded-full px-2 py-0.5 ${PAYMENT_STATUS_COLORS[contract.paymentStatus]}`}>
                    {PAYMENT_STATUS_LABELS[contract.paymentStatus]}
                  </span>
                </div>
                {selectedPaymentIds.size > 0 && (
                  <Button
                    variant="destructive"
                    size="sm"
                    className="gap-1.5 h-8 text-xs"
                    onClick={() => requestDeletePayments([...selectedPaymentIds])}
                  >
                    <Trash2 size={13} />
                    Excluir ({selectedPaymentIds.size})
                  </Button>
                )}
              </div>

              <div className="divide-y divide-border/40 rounded-md border border-border/60">
                {payments.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-center text-muted-foreground">Nenhum pagamento</p>
                ) : (
                  <>
                    <div className="flex items-center gap-3 px-4 py-2 bg-muted/20">
                      <Checkbox
                        checked={allSelected ? true : someSelected ? "indeterminate" : false}
                        onCheckedChange={toggleAll}
                        aria-label="Selecionar todos"
                      />
                      <span className="text-xs text-muted-foreground">
                        {allSelected ? "Desmarcar todos" : "Selecionar todos"}
                      </span>
                    </div>
                    {payments.map((p) => (
                      <div
                        key={p.id}
                        className={`flex items-center gap-3 px-4 py-3 transition-colors ${selectedPaymentIds.has(p.id) ? "bg-primary/5" : ""}`}
                      >
                        <Checkbox
                          checked={selectedPaymentIds.has(p.id)}
                          onCheckedChange={() => togglePayment(p.id)}
                          aria-label={`Selecionar pagamento de ${fmt(p.amount)}`}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{p.description || "Pagamento"}</p>
                          <p className="text-xs text-muted-foreground">{new Date(p.date + "T12:00:00").toLocaleDateString("pt-BR")}</p>
                        </div>
                        <span className="font-medium text-success tabular-nums text-sm mr-2">{fmt(p.amount)}</span>
                        {!isInactive && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                            onClick={() => requestDeletePayments([p.id])}
                            aria-label="Excluir pagamento"
                          >
                            <Trash2 size={13} />
                          </Button>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </div>

              {!isInactive && (
                <div className="rounded-md border border-border/60 bg-muted/20 p-4 space-y-3">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Registrar Pagamento</p>
                  <div>
                    <Label className="text-xs text-muted-foreground">Tipo</Label>
                    <Select value={payForm.tag} onValueChange={handleTagChange}>
                      <SelectTrigger className={isMobile ? "h-12" : ""}>
                        <SelectValue placeholder="Selecione o tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Pagamento avulso</SelectItem>
                        <SelectItem value="sinal">Sinal ({fmt(contract.depositValue)})</SelectItem>
                        <SelectItem value="restante">Restante ({fmt(contract.remainingValue)})</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className={isMobile ? "space-y-3" : "grid grid-cols-3 gap-3"}>
                    <div>
                      <Label className="text-xs text-muted-foreground">Valor (R$)</Label>
                      <CurrencyInput value={payForm.amount} onChange={(v) => setPayForm((p) => ({ ...p, amount: v }))} placeholder="R$ 0,00" />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Data</Label>
                      <Input type="date" value={payForm.date} onChange={(e) => setPayForm((p) => ({ ...p, date: e.target.value }))} className={isMobile ? "h-12" : ""} />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">Descrição</Label>
                      <Input value={payForm.description} onChange={(e) => setPayForm((p) => ({ ...p, description: e.target.value }))} className={isMobile ? "h-12" : ""} />
                    </div>
                  </div>
                  <div className={isMobile ? "flex flex-col gap-2" : "flex gap-2"}>
                    <Button size="sm" onClick={handleAddPayment} className={`gap-1 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                      <Plus size={13} /> Adicionar
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setReceiptModalOpen(true)} className={`gap-1 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-8"}`}>
                      <Receipt size={13} /> Importar Comprovante
                    </Button>
                  </div>
                </div>
              )}
            </div>}

            {contractTab === "documents" && <div className="space-y-4 pt-4">
              <p className={`text-sm font-medium ${docStatusColor}`}>{docStatus}</p>
              <div className="divide-y divide-border/40 rounded-md border border-border/60">
                {docs.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-center text-muted-foreground">Nenhum documento enviado</p>
                ) : (
                  docs.map((d) => (
                    <div key={d.id} className="flex items-center justify-between px-4 py-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{d.name}</p>
                        <p className="text-xs text-muted-foreground">{d.type.toUpperCase()} • {new Date(d.createdAt).toLocaleDateString("pt-BR")}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleDownloadDoc(d)}>
                          <Download size={14} />
                        </Button>
                        {!isInactive && (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => handleDeleteDoc(d)}>
                            <Trash2 size={14} />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {!isInactive && (
                <div className="rounded-md border border-border/60 bg-muted/20 p-4 space-y-3">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Enviar Documento</p>
                  <div className={isMobile ? "space-y-3" : "grid grid-cols-2 gap-3"}>
                    <div>
                      <Label className="text-xs text-muted-foreground">Tipo de documento</Label>
                      <Select value={docType} onValueChange={setDocType}>
                        <SelectTrigger className={isMobile ? "h-12" : ""}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="identidade">Identidade</SelectItem>
                          <SelectItem value="cnh">CNH</SelectItem>
                          <SelectItem value="comprovante_residencia">Comprovante de Residência</SelectItem>
                          <SelectItem value="contrato">Contrato</SelectItem>
                          <SelectItem value="recibo">Recibo</SelectItem>
                          <SelectItem value="outro">Outro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className={isMobile ? "" : "flex items-end"}>
                      <input ref={fileInputRef} type="file" className="hidden" onChange={handleUploadDoc} accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" />
                      <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading} className={`gap-1 text-xs ${isMobile ? "h-12 w-full text-sm font-semibold" : "h-9 w-full"}`}>
                        <Upload size={13} /> {uploading ? "Enviando..." : "Escolher arquivo"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>}

            {contractTab === "history" && <div className="space-y-4 pt-4">
              <div className="divide-y divide-border/40 rounded-md border border-border/60">
                <HistoryItem date={contract.createdAt} text={`Contrato criado • ${contract.eventType}`} />
                {payments.map((p) => (
                  <HistoryItem key={p.id} date={p.createdAt} text={`Pagamento de ${fmt(p.amount)} registrado`} />
                ))}
                {contract.cancelledAt && (
                  <HistoryItem date={contract.cancelledAt} text={`Contrato cancelado por ${contract.cancelledBy || "—"}`} danger />
                )}
              </div>
            </div>}

            {contractTab === "audit" && <div className="space-y-4 pt-4">
              {auditLogs.length === 0 ? (
                <div className="text-center py-8">
                  <ShieldCheck size={32} className="mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhum log de assinatura registrado</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">O log será criado automaticamente quando o cliente assinar o contrato</p>
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="rounded-md border border-border/60 bg-muted/10 p-4 space-y-3">
                    <div className="flex items-center gap-2 mb-1">
                      <ShieldCheck size={16} className="text-primary" />
                      <span className="text-sm font-semibold">Registro de Assinatura Digital</span>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Hash size={12} className="text-muted-foreground shrink-0" />
                        <span className="text-[11px] text-muted-foreground shrink-0">ID:</span>
                        <span className="text-xs font-medium truncate font-mono" title={log.contract_id}>{log.contract_id}</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(log.contract_id);
                            toast.success("ID copiado!");
                          }}
                          className="shrink-0 p-0.5 rounded hover:bg-muted transition-colors"
                          title="Copiar ID"
                        >
                          <Copy size={12} className="text-muted-foreground hover:text-foreground" />
                        </button>
                      </div>
                      <AuditRow icon={FileText} label="Cliente" value={log.client_name} />
                      {log.client_cpf && <AuditRow icon={FileText} label={docLabel(log.client_cpf)} value={log.client_cpf} />}
                      <AuditRow icon={FileText} label="Arquivo" value={log.signed_file_name} />
                      <AuditRow icon={FileText} label="Tipo" value="Rubrica manual" />
                    </div>

                    <hr className="border-border/40" />
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Dados da Assinatura</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <AuditRow icon={Clock} label="Data/Hora" value={new Date(log.signed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} />
                      <AuditRow icon={ShieldCheck} label="Leitura confirmada" value={log.read_confirmed ? "Sim ✓" : "Não"} />
                    </div>

                    <hr className="border-border/40" />
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Dados Técnicos</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <AuditRow icon={Globe} label="IP" value={log.signer_ip || "—"} />
                      <AuditRow icon={log.device_type === "mobile" ? Smartphone : Monitor} label="Dispositivo" value={log.device_type || "—"} />
                      <AuditRow icon={Monitor} label="Sistema" value={log.operating_system || "—"} />
                      <AuditRow icon={Globe} label="Navegador" value={log.browser || "—"} />
                    </div>

                    <hr className="border-border/40" />
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Integridade</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <AuditRow icon={Hash} label="Hash SHA-256" value={log.pdf_hash ? log.pdf_hash.substring(0, 16) + "..." : "—"} />
                      <AuditRow icon={FileText} label="Versão" value={`v${log.contract_version}`} />
                    </div>
                    {log.pdf_hash && (
                      <p className="text-[9px] text-muted-foreground/60 break-all font-mono mt-1">Hash completo: {log.pdf_hash}</p>
                    )}
                  </div>
                ))
              )}
            </div>}
          </div>
          </section>
          </div>
        </div>

        {/* Mobile FAB: Edit contract */}
        {isMobile && !isInactive && onEdit && (
          <button
            onClick={() => { onClose(); setTimeout(() => onEdit(), 100); }}
            className="fixed z-[60] bottom-[calc(var(--safe-bottom)+24px)] right-4 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center active:scale-95 transition-transform"
          >
            <Pencil size={22} />
          </button>
        )}
      </DialogContent>

      {client && (
        <GenerateContractModal
          contract={contract}
          client={client}
          open={generateOpen}
          onOpenChange={setGenerateOpen}
          onGenerated={load}
        />
      )}

      {client && autoGenerateTarget && (
        <GenerateContractModal
          contract={autoGenerateTarget}
          client={client}
          open={!!autoGenerateTarget}
          autoGenerate
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              setAutoGenerateTarget(null);
              onClose();
            }
          }}
          onGenerated={() => {
            load();
            triggerGoogleSync(autoGenerateTarget.id);
          }}
        />
      )}

      <Dialog open={rescheduleOpen} onOpenChange={setRescheduleOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reagendar contrato</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm text-muted-foreground">
              O contrato atual será cancelado, o evento antigo será removido do Google Agenda e um novo contrato será gerado mantendo os dados e pagamentos já registrados.
            </div>
            <div>
              <Label>Nova data</Label>
              <Input
                type="date"
                value={rescheduleDate}
                onChange={(event) => setRescheduleDate(event.target.value)}
                className={isMobile ? "h-12" : ""}
              />
            </div>
            {contract.rentalType === "Locação (2 dias)" && (
              <div>
                <Label>Nova data final</Label>
                <Input
                  type="date"
                  value={rescheduleDateEnd}
                  onChange={(event) => setRescheduleDateEnd(event.target.value)}
                  className={isMobile ? "h-12" : ""}
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRescheduleOpen(false)} disabled={rescheduleSaving}>
                Cancelar
              </Button>
              <Button onClick={handleReschedule} disabled={rescheduleSaving}>
                {rescheduleSaving ? "Reagendando..." : "Confirmar reagendamento"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {client && (
        <KeyDeliveryModal
          contract={contract}
          client={client}
          open={keyDeliveryOpen}
          onOpenChange={setKeyDeliveryOpen}
          onGenerated={load}
        />
      )}

      {client && (
        <EventCheckoutModal
          contract={contract}
          client={client}
          open={checkoutOpen}
          onOpenChange={setCheckoutOpen}
          onCompleted={load}
        />
      )}

      {/* Delete confirmation dialog */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              {paymentIdsToDelete.length === 1
                ? "Tem certeza que deseja excluir este pagamento? O valor restante e o status do contrato serão atualizados automaticamente."
                : `Tem certeza que deseja excluir ${paymentIdsToDelete.length} pagamentos? O valor restante e o status do contrato serão atualizados automaticamente.`}
              <br /><br />
              <span className="font-medium text-destructive">Esta ação não pode ser desfeita.</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmDeletePayments}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Receipt import modal */}
      <ImportReceiptModal
        open={receiptModalOpen}
        onOpenChange={setReceiptModalOpen}
        mode="contract"
        contractId={contractId}
        contractTotal={contract.totalValue}
        contractDeposit={contract.depositValue}
        totalPaid={totalPaid}
        onImported={() => load()}
      />
    </Dialog>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border p-3 min-w-0" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: "var(--fc-primary-lt)" }}>
        <Icon size={15} style={{ color: "var(--fc-primary)" }} />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--fc-text-400)" }}>{label}</p>
        <p className="text-sm font-semibold truncate" style={{ color: "var(--fc-text-900)" }}>{value}</p>
      </div>
    </div>
  );
}

function HistoryItem({ date, text, danger }: { date: string; text: string; danger?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className={`h-1.5 w-1.5 rounded-full shrink-0 ${danger ? "bg-danger" : "bg-primary"}`} />
      <div className="flex-1">
        <p className={`text-sm ${danger ? "text-danger" : ""}`}>{text}</p>
        <p className="text-xs text-muted-foreground">{new Date(date).toLocaleString("pt-BR")}</p>
      </div>
    </div>
  );
}

function AuditRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <Icon size={12} className="text-muted-foreground shrink-0" />
      <span className="text-[11px] text-muted-foreground shrink-0">{label}:</span>
      <span className="text-xs font-medium truncate" title={value}>{value}</span>
    </div>
  );
}
