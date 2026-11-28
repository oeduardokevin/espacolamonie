import { useEffect, useState } from "react";
import { useSearchParams, useParams } from "react-router-dom";
import {
  CheckCircle, Clock, AlertCircle, Download, MessageCircle,
  CreditCard, Calendar, Users, FileText, Loader2, ShieldCheck,
  QrCode, Copy, Upload, ChevronDown, ChevronUp, Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import PublicLayout, { PL, serif, sans } from "@/components/PublicLayout";
import ReceiptUploadOptionsModal from "@/components/ReceiptUploadOptionsModal";
import { docLabel, formatDoc } from "@/lib/document";
import { WHATSAPP as WHATSAPP_NUMBER } from "@/lib/venueInfo";

const PIX_CNPJ = "69.576.538/0001-45";
const PIX_CNPJ_CLEAN = "69576538000145";

const fmt = (v: number) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const fmtDate = (d: string) => {
  if (!d) return "—";
  const parts = d.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return d;
};

function generatePixPayload(amount: number): string {
  const formatField = (id: string, value: string) => `${id}${value.length.toString().padStart(2, "0")}${value}`;
  const merchantAccount = formatField("00", "br.gov.bcb.pix") + formatField("01", PIX_CNPJ_CLEAN);
  const merchantAccountField = formatField("26", merchantAccount);
  const amountStr = amount.toFixed(2);
  let payload = "";
  payload += formatField("00", "01");
  payload += merchantAccountField;
  payload += formatField("52", "0000");
  payload += formatField("53", "986");
  payload += formatField("54", amountStr);
  payload += formatField("58", "BR");
  payload += formatField("59", "ESPACO LAMONIE");
  payload += formatField("60", "RIBEIRAO NEVES");
  payload += formatField("62", formatField("05", "***"));
  payload += "6304";
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) crc = (crc << 1) ^ 0x1021;
      else crc <<= 1;
      crc &= 0xFFFF;
    }
  }
  payload += crc.toString(16).toUpperCase().padStart(4, "0");
  return payload;
}

interface ContractData {
  signature: {
    client_name: string;
    client_phone: string;
    client_cpf?: string;
    signed_at?: string;
    event_type?: string;
    event_date?: string;
  };
  contract: {
    id: string;
    event_type: string;
    event_date: string;
    event_date_end?: string;
    event_time?: string;
    guest_count: number;
    total_value: number;
    deposit_value: number;
    deposit_percent: number;
    remaining_value: number;
    total_paid: number;
    payment_status: string;
    rental_type?: string;
  };
  payments: { description?: string; date: string; amount: number }[];
  company: { name: string; phone?: string };
  token: string;
  pdfUrl?: string;
  slug?: string;
}

const cardStyle = {
  background: PL.white,
  border: `1px solid ${PL.border}`,
  borderRadius: "20px",
  overflow: "hidden" as const,
};

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 28 } },
};

const containerVariants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.09, delayChildren: 0.1 } },
};

function SectionCard({ children, noPad }: { children: React.ReactNode; noPad?: boolean }) {
  return (
    <motion.div variants={cardVariants} style={cardStyle}>
      {noPad ? children : <div style={{ padding: "22px 24px" }}>{children}</div>}
    </motion.div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase" as const, color: PL.textLight, marginBottom: "4px" }}>
      {children}
    </p>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-5">
      <div className="h-7 w-7 rounded-lg flex items-center justify-center" style={{ background: `${PL.green}14` }}>
        <Icon size={14} style={{ color: PL.green }} />
      </div>
      <h3 style={{ fontFamily: serif, fontSize: "17px", fontWeight: 600, color: PL.text }}>{children}</h3>
    </div>
  );
}

function DataRow({ label, value, bold }: { label: string; value: React.ReactNode; bold?: boolean }) {
  return (
    <div className="flex justify-between items-center py-2.5" style={{ borderBottom: `1px solid ${PL.border}` }}>
      <span style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>{label}</span>
      <span style={{ fontFamily: sans, fontSize: "13px", fontWeight: bold ? 700 : 600, color: PL.text }}>{value}</span>
    </div>
  );
}

/**
 * Painel de pagamento reutilizável (mesmo layout para Sinal e Valor restante).
 * Cada instância gerencia seu próprio estado (PIX/cartão, comprovante, etc.).
 */
function PaymentPanel({
  title,
  amount,
  contractId,
  token,
  eventType,
  clientName,
  whatsappNumber,
  description,
}: {
  title: string;
  amount: number;
  contractId: string;
  token: string;
  eventType: string;
  clientName: string;
  whatsappNumber: string;
  description: string;
}) {
  const [showPayment, setShowPayment] = useState(false);
  const [payMethod, setPayMethod] = useState<"pix" | "card" | null>(null);
  const [copied, setCopied] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [receiptSent, setReceiptSent] = useState(false);
  const [cardLoading, setCardLoading] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  const pixPayload = generatePixPayload(amount);
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixPayload)}`;

  const copyPix = async () => {
    try {
      await navigator.clipboard.writeText(pixPayload);
    } catch {
      const el = document.createElement("textarea");
      el.value = pixPayload;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleUploadReceipt = async (file: File) => {
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(",")[1]);
        reader.onerror = () => reject(new Error("Erro ao ler arquivo"));
        reader.readAsDataURL(file);
      });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const FUNC_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sign-contract`;
      const res = await fetch(FUNC_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify({ token, action: "upload-receipt", file_base64: base64, file_name: file.name, file_type: file.type || "image/jpeg", payment_method: "pix" }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        const errText = await res.text();
        let errMsg = "Erro ao enviar comprovante";
        try { errMsg = JSON.parse(errText).error || errMsg; } catch {}
        throw new Error(errMsg);
      }
      const result = await res.json();
      if (result.success) {
        setReceiptSent(true);
        setTimeout(() => window.location.reload(), 2500);
      } else throw new Error(result.error || "Erro ao processar comprovante");
    } catch (err: any) {
      const msg = err?.name === "AbortError" ? "A conexão demorou demais. Tente novamente." : err?.message || "Erro ao enviar comprovante. Tente novamente.";
      alert(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleCardPayment = async () => {
    setCardLoading(true);
    try {
      const CHECKOUT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-mp-checkout`;
      const res = await fetch(CHECKOUT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify({ contract_id: contractId, token, custom_amount: amount, custom_description: `${description} - ${eventType} - Espaço Lamoniê` }),
      });
      const result = await res.json();
      if (!res.ok) {
        if (result.error?.includes("não configurado")) {
          window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Olá! Gostaria de pagar (${description.toLowerCase()}) do meu contrato no cartão.\n\nNome: ${clientName}\nValor: ${fmt(amount)}`)}`, "_blank");
          return;
        }
        throw new Error(result.error || "Erro ao criar checkout");
      }
      const redirectUrl = result.init_point || result.sandbox_init_point;
      if (redirectUrl) window.location.href = redirectUrl;
      else throw new Error("URL de checkout não retornada");
    } catch (err: any) {
      alert(err?.message || "Erro ao criar pagamento. Tente novamente.");
    } finally {
      setCardLoading(false);
    }
  };

  return (
    <>
      <SectionCard noPad>
        <button
          onClick={() => { setShowPayment(!showPayment); setPayMethod(null); setReceiptSent(false); }}
          className="w-full flex items-center justify-between"
          style={{ padding: "20px 24px" }}
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl flex items-center justify-center" style={{ background: `${PL.green}14` }}>
              <CreditCard size={16} style={{ color: PL.green }} />
            </div>
            <div className="text-left">
              <p style={{ fontFamily: serif, fontSize: "16px", fontWeight: 600, color: PL.text }}>{title}</p>
              <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 700, color: PL.green }}>{fmt(amount)}</p>
            </div>
          </div>
          {showPayment
            ? <ChevronUp size={18} style={{ color: PL.textLight }} />
            : <ChevronDown size={18} style={{ color: PL.textLight }} />}
        </button>

        <AnimatePresence>
          {showPayment && !receiptSent && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              style={{ overflow: "hidden" }}
            >
              <div style={{ padding: "0 24px 24px", borderTop: `1px solid ${PL.border}` }}>
                {!payMethod && (
                  <div className="space-y-3 mt-5">
                    <SectionLabel>Escolha a forma de pagamento</SectionLabel>
                    <button
                      onClick={() => setPayMethod("pix")}
                      className="w-full flex items-center gap-4 rounded-2xl p-4 text-left transition-all"
                      style={{ background: PL.bg, border: `1px solid ${PL.border}` }}
                      onMouseEnter={e => (e.currentTarget.style.borderColor = PL.green)}
                      onMouseLeave={e => (e.currentTarget.style.borderColor = PL.border)}
                    >
                      <div className="h-12 w-12 rounded-xl flex items-center justify-center shrink-0" style={{ background: "#ECFDF3" }}>
                        <QrCode size={22} style={{ color: "#16A34A" }} />
                      </div>
                      <div>
                        <p style={{ fontFamily: sans, fontSize: "14px", fontWeight: 600, color: PL.text }}>PIX</p>
                        <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted }}>Pagamento instantâneo via QR Code</p>
                      </div>
                    </button>
                    <button
                      onClick={() => setPayMethod("card")}
                      className="w-full flex items-center gap-4 rounded-2xl p-4 text-left transition-all"
                      style={{ background: PL.bg, border: `1px solid ${PL.border}` }}
                      onMouseEnter={e => (e.currentTarget.style.borderColor = "#3B82F6")}
                      onMouseLeave={e => (e.currentTarget.style.borderColor = PL.border)}
                    >
                      <div className="h-12 w-12 rounded-xl flex items-center justify-center shrink-0" style={{ background: "#EFF6FF" }}>
                        <CreditCard size={22} style={{ color: "#3B82F6" }} />
                      </div>
                      <div>
                        <p style={{ fontFamily: sans, fontSize: "14px", fontWeight: 600, color: PL.text }}>Cartão de crédito</p>
                        <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted }}>Pagamento em até 12x via Mercado Pago</p>
                      </div>
                    </button>
                  </div>
                )}

                {payMethod === "pix" && (
                  <div className="space-y-5 mt-5">
                    <button onClick={() => setPayMethod(null)} style={{ fontFamily: sans, fontSize: "12px", color: PL.green }}>← Voltar</button>
                    <div className="text-center">
                      <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted }}>Valor a pagar</p>
                      <p style={{ fontFamily: serif, fontSize: "32px", fontWeight: 700, color: PL.green }}>{fmt(amount)}</p>
                    </div>
                    <div className="flex justify-center">
                      <div className="rounded-2xl p-3" style={{ background: PL.white, border: `1px solid ${PL.border}`, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                        <img src={qrUrl} alt="QR Code PIX" className="w-[200px] h-[200px]" />
                      </div>
                    </div>
                    <div className="rounded-2xl p-4" style={{ background: PL.bg, border: `1px solid ${PL.border}` }}>
                      <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textLight, marginBottom: "6px" }}>Chave PIX (CNPJ)</p>
                      <div className="flex items-center gap-2">
                        <code style={{ fontFamily: "monospace", fontSize: "14px", color: PL.text, flex: 1, wordBreak: "break-all" as const }}>{PIX_CNPJ}</code>
                        <button
                          onClick={copyPix}
                          className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all"
                          style={{ background: copied ? "#ECFDF3" : PL.white, color: copied ? "#16A34A" : PL.green, border: `1px solid ${copied ? "#16A34A33" : PL.border}`, fontFamily: sans }}
                        >
                          <Copy size={13} /> {copied ? "Copiado!" : "Copiar"}
                        </button>
                      </div>
                    </div>
                    <div>
                      <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 600, color: PL.text, marginBottom: "8px" }}>Enviar comprovante</p>
                      <button
                        onClick={() => setReceiptModalOpen(true)}
                        disabled={uploading}
                        className="w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold transition-all"
                        style={{ background: uploading ? PL.bg : `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, color: uploading ? PL.textMuted : "white", fontFamily: sans, fontSize: "14px", border: `1px solid ${uploading ? PL.border : "transparent"}` }}
                      >
                        {uploading ? <><Loader2 size={16} className="animate-spin" /> Enviando…</> : <><Upload size={16} /> Enviar comprovante</>}
                      </button>
                      <ReceiptUploadOptionsModal
                        open={receiptModalOpen}
                        onOpenChange={setReceiptModalOpen}
                        uploading={uploading}
                        onFileSelected={handleUploadReceipt}
                      />
                    </div>
                  </div>
                )}

                {payMethod === "card" && (
                  <div className="space-y-5 mt-5">
                    <button onClick={() => setPayMethod(null)} style={{ fontFamily: sans, fontSize: "12px", color: PL.green }}>← Voltar</button>
                    <div className="text-center space-y-1">
                      <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted }}>Valor a pagar</p>
                      <p style={{ fontFamily: serif, fontSize: "32px", fontWeight: 700, color: PL.green }}>{fmt(amount)}</p>
                      <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted }}>Pagamento seguro via Mercado Pago</p>
                    </div>
                    <button
                      onClick={handleCardPayment}
                      disabled={cardLoading}
                      className="w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold"
                      style={{ background: cardLoading ? PL.bg : "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)", color: cardLoading ? PL.textMuted : "white", fontFamily: sans, fontSize: "14px", border: `1px solid ${cardLoading ? PL.border : "transparent"}` }}
                    >
                      {cardLoading ? <><Loader2 size={16} className="animate-spin" /> Preparando…</> : <><CreditCard size={16} /> Pagar com cartão de crédito</>}
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {showPayment && receiptSent && (
          <div className="text-center space-y-3 pb-6 px-6">
            <div className="h-14 w-14 rounded-full flex items-center justify-center mx-auto" style={{ background: "#ECFDF3" }}>
              <CheckCircle size={26} style={{ color: "#16A34A" }} />
            </div>
            <h4 style={{ fontFamily: serif, fontSize: "18px", fontWeight: 700, color: PL.text }}>Comprovante enviado!</h4>
            <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Recebemos seu comprovante. A página será atualizada em instantes.</p>
            <Loader2 size={16} className="animate-spin mx-auto" style={{ color: PL.textLight }} />
          </div>
        )}
      </SectionCard>

    </>
  );
}

export default function ClientContractView() {
  const [searchParams] = useSearchParams();
  const { slug: urlSlug } = useParams<{ slug: string }>();
  const tokenParam = searchParams.get("token");

  const [data, setData] = useState<ContractData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tokenParam && !urlSlug) {
      setLoading(false);
      setError("Token de acesso não informado.");
      return;
    }
    const load = async () => {
      try {
        const qp = urlSlug ? `action=get-contract&slug=${urlSlug}` : `action=get-contract&token=${tokenParam}`;
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/contract-public-access?${qp}`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Erro ao carregar contrato");
        setData(json);
        if (tokenParam && json.slug) {
          window.history.replaceState(null, "", `/contrato/${json.slug}`);
        }
      } catch (e: any) {
        setError(e.message || "Erro ao carregar contrato");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [tokenParam, urlSlug]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: PL.bg }}>
        <div className="h-10 w-10 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: PL.green, borderTopColor: "transparent" }} />
        <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Carregando seu contrato…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-5" style={{ background: PL.bg }}>
        <div className="rounded-3xl p-8 text-center space-y-4 max-w-sm w-full" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
          <div className="h-14 w-14 rounded-full flex items-center justify-center mx-auto" style={{ background: "#FEF2F2" }}>
            <AlertCircle size={24} style={{ color: "#DC2626" }} />
          </div>
          <h1 style={{ fontFamily: serif, fontSize: "20px", fontWeight: 700, color: PL.text }}>Acesso inválido</h1>
          <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>{error || "Token inválido ou expirado."}</p>
        </div>
      </div>
    );
  }

  const { signature: sig, contract, payments, company } = data;
  const whatsappNumber = company.phone?.replace(/\D/g, "") || WHATSAPP_NUMBER;
  const depositValue = Number(contract.deposit_value) || (Number(contract.total_value) * Number(contract.deposit_percent)) / 100;
  const isPaid = contract.payment_status === "paid" || contract.total_paid >= depositValue;
  const isSigned = !!sig.signed_at;
  const remainingValue = Number(contract.remaining_value);
  const hasRemaining = remainingValue > 0;
  // "Pagar sinal" aparece apenas enquanto NENHUM pagamento foi feito (sinal
  // ainda não realizado). Após o sinal, payment_status vira deposit_paid/paid_full.
  const showDepositPayment = contract.payment_status === "pending" && depositValue > 0;

  const firstName = sig.client_name?.split(" ")[0] || "Cliente";

  return (
    <PublicLayout companyName={company.name}>
      <motion.div className="space-y-5" initial="hidden" animate="show" variants={containerVariants}>

        {/* Welcome hero */}
        <motion.div variants={cardVariants} className="text-center py-6">
          <div
            className="inline-flex items-center justify-center h-16 w-16 rounded-2xl mb-5"
            style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, boxShadow: `0 8px 24px rgba(31,77,58,0.22)` }}
          >
            <Sparkles size={26} style={{ color: "white" }} />
          </div>
          <h1 style={{ fontFamily: serif, fontSize: "26px", fontWeight: 700, color: PL.text, lineHeight: 1.2 }}>
            Olá, {firstName}!
          </h1>
          <p style={{ fontFamily: sans, fontSize: "14px", color: PL.textMuted, marginTop: "6px" }}>
            Aqui estão todos os detalhes do seu evento.
          </p>

          {/* Status pills */}
          <div className="flex flex-wrap gap-2 justify-center mt-5">
            {isSigned && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold" style={{ background: "#ECFDF3", color: "#16A34A", fontFamily: sans }}>
                <CheckCircle size={11} /> Contrato assinado
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold" style={{
              background: isPaid ? "#ECFDF3" : "#FFFAEB",
              color: isPaid ? "#16A34A" : "#B45309",
              fontFamily: sans,
            }}>
              {isPaid ? <CheckCircle size={11} /> : <Clock size={11} />}
              {isPaid ? "Sinal pago" : "Sinal pendente"}
            </span>
          </div>
        </motion.div>

        {/* Event details */}
        <SectionCard noPad>
          <div style={{ padding: "20px 24px 4px" }}>
            <SectionTitle icon={Calendar}>Dados do Evento</SectionTitle>
          </div>
          <div style={{ padding: "0 24px 20px" }}>
            <DataRow label="Tipo de evento" value={contract.event_type || sig.event_type} />
            <DataRow label="Data" value={
              <>
                {fmtDate(contract.event_date || sig.event_date)}
                {contract.event_date_end ? ` · até ${fmtDate(contract.event_date_end)}` : ""}
              </>
            } />
            {contract.event_time && <DataRow label="Horário" value={contract.event_time} />}
            {contract.guest_count > 0 && (
              <DataRow label="Convidados" value={
                <span className="flex items-center gap-1">
                  <Users size={13} style={{ color: PL.green }} /> {contract.guest_count}
                </span>
              } />
            )}
            {contract.rental_type && <DataRow label="Tipo de locação" value={contract.rental_type} />}
          </div>
        </SectionCard>

        {/* Financial */}
        <SectionCard noPad>
          <div style={{ padding: "20px 24px 4px" }}>
            <SectionTitle icon={CreditCard}>Financeiro</SectionTitle>
          </div>
          <div style={{ padding: "0 24px 20px" }}>
            <DataRow label="Valor total" value={fmt(contract.total_value)} />
            <DataRow label={`Sinal (${contract.deposit_percent}%)`} value={fmt(depositValue)} />
            <DataRow label="Total pago" value={
              <span style={{ color: "#16A34A" }}>{fmt(contract.total_paid)}</span>
            } />
            <div className="flex justify-between items-center pt-3">
              <span style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Valor restante</span>
              <span style={{ fontFamily: serif, fontSize: "22px", fontWeight: 700, color: hasRemaining ? PL.text : "#16A34A" }}>
                {hasRemaining ? fmt(remainingValue) : "Quitado ✓"}
              </span>
            </div>

            {/* Payment history */}
            {payments.length > 0 && (
              <div className="mt-5 pt-5" style={{ borderTop: `1px solid ${PL.border}` }}>
                <SectionLabel>Histórico de pagamentos</SectionLabel>
                <div className="space-y-2 mt-3">
                  {payments.map((p, i) => (
                    <div key={i} className="flex justify-between items-center rounded-xl px-3 py-2.5" style={{ background: PL.bg }}>
                      <div>
                        <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 600, color: PL.text }}>{p.description || "Pagamento"}</p>
                        <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textLight }}>{fmtDate(p.date)}</p>
                      </div>
                      <span style={{ fontFamily: sans, fontSize: "13px", fontWeight: 700, color: "#16A34A" }}>{fmt(p.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        {/* Pagamento do sinal (quando ainda pendente) */}
        {showDepositPayment && (
          <PaymentPanel
            title="Pagar sinal"
            amount={depositValue}
            description="Sinal"
            contractId={contract.id}
            token={data.token}
            eventType={contract.event_type}
            clientName={sig.client_name}
            whatsappNumber={whatsappNumber}
          />
        )}

        {/* Pagamento do valor restante */}
        {hasRemaining && (
          <PaymentPanel
            title="Pagar valor restante"
            amount={remainingValue}
            description="Pagamento restante"
            contractId={contract.id}
            token={data.token}
            eventType={contract.event_type}
            clientName={sig.client_name}
            whatsappNumber={whatsappNumber}
          />
        )}

        {/* Client info */}
        <SectionCard noPad>
          <div style={{ padding: "20px 24px 4px" }}>
            <SectionTitle icon={FileText}>Seus Dados</SectionTitle>
          </div>
          <div style={{ padding: "0 24px 20px" }}>
            <DataRow label="Nome" value={sig.client_name} />
            {sig.client_phone && <DataRow label="Telefone" value={sig.client_phone} />}
            {sig.client_cpf && <DataRow label={docLabel(sig.client_cpf)} value={formatDoc(sig.client_cpf)} />}
          </div>
        </SectionCard>

        {/* Actions */}
        <div className="space-y-3 pt-1">
          {isSigned && data.pdfUrl && (
            <button
              onClick={() => window.open(data.pdfUrl!, "_blank")}
              className="w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold transition-all"
              style={{ background: "#ECFDF3", color: "#16A34A", fontFamily: sans, fontSize: "14px", border: "1px solid #16A34A22" }}
            >
              <Download size={16} /> Baixar contrato assinado
            </button>
          )}
          <button
            onClick={() => window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Olá! Sou ${sig.client_name}, gostaria de informações sobre meu contrato.`)}`, "_blank")}
            className="w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold"
            style={{ background: PL.white, color: PL.green, fontFamily: sans, fontSize: "14px", border: `1px solid ${PL.border}` }}
          >
            <MessageCircle size={16} /> Falar no WhatsApp
          </button>
        </div>

        <div className="flex items-center justify-center gap-2 pt-2">
          <ShieldCheck size={13} style={{ color: PL.textLight }} />
          <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textLight }}>Acesso seguro via link exclusivo</p>
        </div>

      </motion.div>
    </PublicLayout>
  );
}
