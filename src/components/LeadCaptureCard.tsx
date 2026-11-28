import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Loader2, CheckCircle2, ChevronRight, MessageCircle } from "lucide-react";
import { track } from "@/lib/track";
import { getStoredUtm } from "@/lib/utmTracker";
import { waLink } from "@/lib/venueInfo";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function phoneMask(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export interface LeadContext {
  eventType?: string;
  guests?: number | null;
  date?: string | null;
  price?: number | null;
}

/**
 * Captura de lead com dois campos.
 *
 * Antes o site só guardava dados de quem reservava (13 campos + dois
 * documentos) ou agendava visita. Todo o resto do tráfego saía sem deixar
 * rastro. Nome e telefone bastam para o atendimento retomar a conversa — e
 * cada campo a mais custa de 5% a 10% de conclusão, então paramos em dois.
 *
 * O formulário abre no lugar, sem tirar a pessoa do fluxo de reserva.
 */
export default function LeadCaptureCard({ ctx }: { ctx: LeadContext }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = name.trim().length >= 2 && phone.replace(/\D/g, "").length >= 10;

  async function submit() {
    if (!valid || sending) return;
    setSending(true); setError(null);
    try {
      const utm = getStoredUtm();
      let sessionId = "";
      try { sessionId = sessionStorage.getItem("lamonie:sid") || ""; } catch { /* noop */ }

      const res = await fetch(`${SUPABASE_URL}/functions/v1/capture-lead`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          phone,
          eventType: ctx.eventType || "",
          guests: ctx.guests || 0,
          eventDate: ctx.date || "",
          price: ctx.price || 0,
          utm_source: utm.utm_source || "",
          session_id: sessionId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Não foi possível enviar agora.");
      track("lead_capture");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar agora. Tente pelo WhatsApp.");
    } finally {
      setSending(false);
    }
  }

  // ---------------------------------------------------------------- enviado
  if (done) {
    const msg =
      `Olá! Sou ${name.trim()}, pedi a proposta pelo site do Espaço Lamoniê. 💚` +
      (ctx.eventType ? `\n• Evento: ${ctx.eventType}` : "") +
      (ctx.guests ? `\n• Convidados: ${ctx.guests}` : "");
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        style={{ background: "#EAF4EE", border: `1px solid ${PL.greenLight}44`, borderRadius: 18, padding: 18, fontFamily: sans }}
      >
        <p style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 15, fontWeight: 700, color: PL.green }}>
          <CheckCircle2 size={19} /> Pronto, {name.trim().split(" ")[0]}!
        </p>
        <p style={{ fontSize: 13.5, color: "#3F5A4B", marginTop: 6, lineHeight: 1.5 }}>
          Recebemos seu contato e vamos te chamar no WhatsApp com a proposta completa.
          Se preferir adiantar, é só falar com a gente agora.
        </p>
        <a
          href={waLink(msg)} target="_blank" rel="noopener noreferrer"
          style={{
            marginTop: 13, width: "100%", height: 48, borderRadius: 13, textDecoration: "none",
            background: "#25D366", color: "#fff", fontWeight: 700, fontSize: 14, fontFamily: sans,
            display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          <MessageCircle size={18} /> Falar agora no WhatsApp
        </a>
      </motion.div>
    );
  }

  // ---------------------------------------------------------------- fechado
  if (!open) {
    return (
      <motion.button
        whileTap={{ scale: 0.985 }}
        onClick={() => setOpen(true)}
        style={{
          display: "flex", alignItems: "center", gap: 14, padding: 16, borderRadius: 18,
          cursor: "pointer", textAlign: "left", width: "100%", fontFamily: sans,
          background: PL.white, border: `1.5px dashed ${PL.greenLight}66`, color: PL.text,
        }}
      >
        <span style={{ width: 46, height: 46, borderRadius: 13, display: "grid", placeItems: "center", flexShrink: 0, background: `${PL.green}0F`, color: PL.green }}>
          <Send size={20} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 15.5, fontWeight: 700 }}>Receber a proposta no WhatsApp</span>
          <span style={{ display: "block", fontSize: 12.5, color: PL.textMuted, marginTop: 2, lineHeight: 1.4 }}>
            Só nome e telefone. A gente te manda tudo por escrito.
          </span>
        </span>
        <ChevronRight size={18} color={PL.textLight} style={{ flexShrink: 0 }} />
      </motion.button>
    );
  }

  // ---------------------------------------------------------------- aberto
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key="form"
        initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
        style={{ overflow: "hidden", background: PL.white, border: `1.5px solid ${PL.green}33`, borderRadius: 18, padding: 18, fontFamily: sans }}
      >
        <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green }}>Receber a proposta</p>
        <p style={{ fontSize: 12.5, color: PL.textMuted, marginTop: 3, lineHeight: 1.45 }}>
          Mandamos os valores e o que está incluso no seu WhatsApp.
        </p>

        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          <div>
            <label htmlFor="lead-name" style={{ display: "block", fontSize: 12, fontWeight: 700, color: PL.text, marginBottom: 5 }}>Seu nome</label>
            <input
              id="lead-name" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Como podemos te chamar?" autoComplete="name"
              style={{ width: "100%", height: 48, borderRadius: 12, border: `1.5px solid ${PL.border}`, padding: "0 14px", fontSize: 15, fontFamily: sans, outline: "none", boxSizing: "border-box", background: PL.bg }}
            />
          </div>
          <div>
            <label htmlFor="lead-phone" style={{ display: "block", fontSize: 12, fontWeight: 700, color: PL.text, marginBottom: 5 }}>WhatsApp</label>
            <input
              id="lead-phone" value={phone} onChange={(e) => setPhone(phoneMask(e.target.value))}
              placeholder="(31) 90000-0000" inputMode="tel" autoComplete="tel"
              style={{ width: "100%", height: 48, borderRadius: 12, border: `1.5px solid ${PL.border}`, padding: "0 14px", fontSize: 15, fontFamily: sans, outline: "none", boxSizing: "border-box", background: PL.bg }}
            />
          </div>
        </div>

        {error && (
          <p role="alert" style={{ fontSize: 12.5, color: "#B42318", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 10, padding: "9px 12px", marginTop: 11 }}>
            {error}
          </p>
        )}

        <button
          onClick={submit} disabled={!valid || sending}
          style={{
            marginTop: 13, width: "100%", height: 50, borderRadius: 14, border: "none",
            background: valid && !sending ? PL.green : "#C7CFC9", color: "#fff",
            fontWeight: 700, fontSize: 14.5, fontFamily: sans,
            cursor: valid && !sending ? "pointer" : "default",
            display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          {sending ? <><Loader2 size={17} className="animate-spin" /> Enviando…</> : <><Send size={17} /> Quero receber</>}
        </button>

        <p style={{ fontSize: 11, color: PL.textLight, marginTop: 9, textAlign: "center", lineHeight: 1.45 }}>
          Usamos seus dados só para falar sobre o seu evento.
        </p>
      </motion.div>
    </AnimatePresence>
  );
}
