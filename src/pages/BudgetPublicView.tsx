import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { MessageCircle, Users, Calendar, Sparkles, PartyPopper, MapPin, Phone, Instagram, FileText } from "lucide-react";
import { motion } from "framer-motion";
import { getBudgetByToken, getBudgetItemsByToken, Budget, BudgetItem } from "@/data/budgetStore";
import { PL, serif, sans } from "@/components/PublicLayout";
import { WHATSAPP as LAMONIE_PHONE, WHATSAPP_DISPLAY } from "@/lib/venueInfo";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtDate = (d: string | null) => {
  if (!d) return "—";
  const date = new Date(d + "T12:00:00");
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
};


const containerVariants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.1 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 300, damping: 28 } },
};

export default function BudgetPublicView() {
  const { token } = useParams<{ token: string }>();
  const [budget, setBudget] = useState<Budget | null>(null);
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const load = async () => {
      if (!token) { setNotFound(true); setLoading(false); return; }
      const b = await getBudgetByToken(token);
      if (!b) { setNotFound(true); setLoading(false); return; }
      setBudget(b);
      setItems(await getBudgetItemsByToken(token));
      setLoading(false);
    };
    load();
  }, [token]);

  if (loading) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: PL.bg }}>
      <div className="h-10 w-10 rounded-full border-2 animate-spin" style={{ borderColor: PL.green, borderTopColor: "transparent" }} />
      <p style={{ fontFamily: sans, color: PL.textMuted, fontSize: "14px" }}>Carregando orçamento…</p>
    </div>
  );

  if (notFound || !budget) return (
    <div className="min-h-screen flex items-center justify-center p-5" style={{ background: PL.bg }}>
      <div className="rounded-3xl p-8 text-center space-y-4 max-w-sm w-full" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
        <div className="h-14 w-14 rounded-full flex items-center justify-center mx-auto" style={{ background: `${PL.green}12` }}>
          <Sparkles size={24} style={{ color: PL.green }} />
        </div>
        <h1 style={{ fontFamily: serif, fontSize: "20px", fontWeight: 700, color: PL.text }}>Orçamento não encontrado</h1>
        <p style={{ fontFamily: sans, color: PL.textMuted, fontSize: "13px" }}>O link pode ter expirado ou estar incorreto.</p>
      </div>
    </div>
  );

  const confirmWhatsApp = () => {
    const msg = encodeURIComponent(
      `Olá! Vi o orçamento do Espaço Lamoniê e concordo com o valor apresentado.\n\n` +
      `Nome: ${budget.clientName}\n` +
      `Evento: ${budget.eventType || "—"}\n` +
      `Data: ${fmtDate(budget.eventDate)}\n` +
      `Valor final: ${fmt(budget.finalTotal)}\n\n` +
      `Quero continuar com o atendimento para seguirmos com a reserva.`
    );
    window.open(`https://wa.me/${LAMONIE_PHONE}?text=${msg}`, "_blank");
  };

  return (
    <div style={{ minHeight: "100dvh", background: PL.bg, fontFamily: sans }}>
      {/* Brand top bar */}
      <div style={{ height: "3px", background: `linear-gradient(90deg, ${PL.green} 0%, #3A9466 50%, ${PL.green} 100%)` }} />

      {/* Sticky header */}
      <header className="sticky top-0 z-30" style={{ background: "rgba(250,248,244,0.92)", backdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}` }}>
        <div className="max-w-2xl mx-auto px-5 py-3.5 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: "0 2px 8px rgba(31,77,58,0.12)" }}>
            <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-7 w-7 object-contain" />
          </div>
          <div>
            <p style={{ fontFamily: sans, fontWeight: 600, fontSize: "14px", color: PL.green, lineHeight: 1.1 }}>Espaço Lamoniê</p>
            <p style={{ fontFamily: sans, fontSize: "10px", color: PL.textLight, letterSpacing: "0.06em" }}>Proposta Comercial</p>
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-5 py-8 sm:py-12">
        <motion.div className="space-y-5" variants={containerVariants} initial="hidden" animate="show">

          {/* Hero */}
          <motion.div variants={cardVariants} className="text-center py-4">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl mb-5"
              style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: "0 8px 32px rgba(31,77,58,0.15)" }}>
              <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-16 w-16 object-contain" />
            </div>
            <p style={{ fontFamily: sans, fontSize: "11px", fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: PL.green, marginBottom: "6px" }}>
              Espaço Lamoniê
            </p>
            <h1 style={{ fontFamily: serif, fontSize: "30px", fontWeight: 700, color: PL.text, lineHeight: 1.2 }}>
              Proposta Comercial
            </h1>
            <div className="flex items-center justify-center gap-3 mt-4">
              <div style={{ width: "40px", height: "1px", background: PL.green, opacity: 0.2 }} />
              <div className="h-1.5 w-1.5 rounded-full" style={{ background: PL.gold, opacity: 0.7 }} />
              <div style={{ width: "40px", height: "1px", background: PL.green, opacity: 0.2 }} />
            </div>
          </motion.div>

          {/* Client & Event Info */}
          <motion.div variants={cardVariants} className="rounded-2xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
            <div style={{ padding: "20px 24px 16px", borderBottom: `1px solid ${PL.border}` }}>
              <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight, marginBottom: "4px" }}>
                Preparado para
              </p>
              <p style={{ fontFamily: serif, fontSize: "22px", fontWeight: 600, color: PL.text }}>
                {budget.clientName}
              </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0" }}>
              {[
                { icon: PartyPopper, label: "Evento", value: budget.eventType || "—" },
                { icon: Calendar, label: "Data", value: fmtDate(budget.eventDate) },
                { icon: Users, label: "Pessoas", value: String(budget.guestCount) },
              ].map((col, i) => (
                <div key={col.label} style={{ padding: "16px 20px", borderRight: i < 2 ? `1px solid ${PL.border}` : "none" }}>
                  <div className="flex items-center gap-1.5 mb-1">
                    <col.icon size={11} style={{ color: PL.green }} />
                    <p style={{ fontFamily: sans, fontSize: "9px", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: PL.textLight }}>{col.label}</p>
                  </div>
                  <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 600, color: PL.text }}>{col.value}</p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Items */}
          <motion.div variants={cardVariants} className="rounded-2xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
            <div style={{ padding: "18px 24px", borderBottom: `1px solid ${PL.border}` }}>
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-lg flex items-center justify-center" style={{ background: `${PL.green}12` }}>
                  <FileText size={13} style={{ color: PL.green }} />
                </div>
                <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight }}>
                  Itens inclusos
                </p>
              </div>
            </div>
            <div>
              {items.map((item, idx) => (
                <div key={item.id} className="flex justify-between items-center" style={{ padding: "15px 24px", borderBottom: idx < items.length - 1 ? `1px solid ${PL.bg}` : "none" }}>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontFamily: sans, fontSize: "14px", fontWeight: 500, color: PL.text }}>{item.name}</p>
                    <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textLight, marginTop: "2px" }}>{item.quantity} {item.unitLabel}</p>
                  </div>
                  <p style={{ fontFamily: sans, fontSize: "15px", fontWeight: 700, color: PL.green, marginLeft: "16px", whiteSpace: "nowrap" }}>
                    {fmt(item.finalValue)}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Total */}
          <motion.div variants={cardVariants} className="rounded-2xl overflow-hidden"
            style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, boxShadow: "0 8px 32px rgba(31,77,58,0.22)" }}>
            <div className="flex justify-between items-baseline" style={{ padding: "24px 28px" }}>
              <p style={{ fontFamily: serif, fontSize: "18px", fontWeight: 600, color: "rgba(255,255,255,0.85)" }}>Total Final</p>
              <p style={{ fontFamily: serif, fontSize: "32px", fontWeight: 700, color: "#FFFFFF" }}>{fmt(budget.finalTotal)}</p>
            </div>
          </motion.div>

          {/* Notes */}
          {budget.notes && (
            <motion.div variants={cardVariants} className="rounded-2xl" style={{ background: PL.white, border: `1px solid ${PL.border}`, padding: "20px 24px" }}>
              <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight, marginBottom: "10px" }}>
                Observações
              </p>
              <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                {budget.notes}
              </p>
            </motion.div>
          )}

          {/* CTA */}
          <motion.div variants={cardVariants} className="text-center pt-2">
            <motion.button
              onClick={confirmWhatsApp}
              whileHover={{ y: -3, boxShadow: "0 12px 36px rgba(37,211,102,0.42)" }}
              whileTap={{ scale: 0.97 }}
              style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                gap: "10px", width: "100%", maxWidth: "440px", padding: "18px 32px",
                borderRadius: "16px", border: "none", cursor: "pointer",
                background: "linear-gradient(135deg, #25D366 0%, #128C7E 100%)",
                color: "#FFFFFF", fontFamily: sans, fontSize: "15px", fontWeight: 700,
                boxShadow: "0 4px 20px rgba(37,211,102,0.3)",
              }}
            >
              <MessageCircle size={20} />
              Concordo e quero continuar
            </motion.button>
            <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textLight, marginTop: "12px" }}>
              Você será direcionado para o WhatsApp do Espaço Lamoniê
            </p>
          </motion.div>

        </motion.div>
      </div>

      {/* Footer */}
      <footer className="max-w-2xl mx-auto px-5 pb-10 pt-4">
        <div className="rounded-2xl p-6 text-center space-y-3" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
          <div className="flex items-center justify-center gap-3 mb-2">
            <div style={{ width: "32px", height: "1px", background: PL.green, opacity: 0.2 }} />
            <div className="h-1.5 w-1.5 rounded-full" style={{ background: PL.gold, opacity: 0.6 }} />
            <div style={{ width: "32px", height: "1px", background: PL.green, opacity: 0.2 }} />
          </div>
          <p style={{ fontFamily: serif, fontSize: "16px", fontWeight: 600, color: PL.green }}>Espaço Lamoniê</p>
          <div className="flex flex-col items-center gap-1.5 text-xs" style={{ color: PL.textMuted }}>
            <div className="flex items-center gap-1.5">
              <MapPin size={11} style={{ color: PL.green, opacity: 0.7 }} />
              <span>Rua Cascadura, 380 — Botafogo, Ribeirão das Neves / MG</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Phone size={11} style={{ color: PL.green, opacity: 0.7 }} />
              <a href={`tel:${LAMONIE_PHONE}`} style={{ color: PL.green }}>{WHATSAPP_DISPLAY}</a>
            </div>
            <div className="flex items-center gap-1.5">
              <Instagram size={11} style={{ color: PL.green, opacity: 0.7 }} />
              <a href="https://instagram.com/espacolamonie" target="_blank" rel="noreferrer" style={{ color: PL.green }}>@espacolamonie</a>
            </div>
          </div>
          <p style={{ fontSize: "10px", color: PL.textLight, marginTop: "8px" }}>Espaço Lamoniê © {new Date().getFullYear()}</p>
        </div>
      </footer>
    </div>
  );
}
