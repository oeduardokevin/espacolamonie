import { motion } from "framer-motion";
import { MapPin, Phone, Instagram } from "lucide-react";
import { WHATSAPP, WHATSAPP_DISPLAY } from "@/lib/venueInfo";

const PL = {
  green: "#1F4D3A",
  greenLight: "#2D7A50",
  gold: "#C9A84C",
  bg: "#FAF8F4",
  white: "#FFFFFF",
  text: "#111827",
  textMuted: "#6B7280",
  textLight: "#9CA3AF",
  border: "#EDE9E3",
};

const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

interface PublicLayoutProps {
  children: React.ReactNode;
  maxWidth?: string;
  showFooter?: boolean;
  companyName?: string;
}

export default function PublicLayout({
  children,
  maxWidth = "max-w-2xl",
  showFooter = true,
  companyName = "Espaço Lamoniê",
}: PublicLayoutProps) {
  return (
    <div style={{ minHeight: "100dvh", background: PL.bg, fontFamily: sans }}>
      {/* Decorative top bar */}
      <div style={{ height: "3px", background: `linear-gradient(90deg, ${PL.green} 0%, #3A9466 50%, ${PL.green} 100%)` }} />

      {/* Header */}
      <header
        className="sticky top-0 z-30"
        style={{
          background: "rgba(250,248,244,0.92)",
          backdropFilter: "blur(12px)",
          borderBottom: `1px solid ${PL.border}`,
        }}
      >
        <div className={`${maxWidth} mx-auto px-5 py-3.5 flex items-center gap-3`}>
          <div
            className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: "0 2px 8px rgba(31,77,58,0.12)" }}
          >
            <img
              src="/images/logo-lamonie.png"
              alt="Lamoniê"
              className="h-7 w-7 object-contain"
            />
          </div>
          <div>
            <p style={{ fontFamily: sans, fontWeight: 600, fontSize: "14px", color: PL.green, lineHeight: 1.1 }}>
              {companyName}
            </p>
            <p style={{ fontFamily: sans, fontSize: "10px", color: PL.textLight, letterSpacing: "0.06em" }}>
              Área do Cliente
            </p>
          </div>
        </div>
      </header>

      {/* Content */}
      <motion.main
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className={`${maxWidth} mx-auto px-5 py-8`}
      >
        {children}
      </motion.main>

      {/* Footer */}
      {showFooter && (
        <footer className={`${maxWidth} mx-auto px-5 pb-10 pt-4`}>
          <div
            className="rounded-2xl p-6 text-center space-y-3"
            style={{ background: PL.white, border: `1px solid ${PL.border}` }}
          >
            {/* Divider */}
            <div className="flex items-center justify-center gap-3 mb-2">
              <div style={{ width: "32px", height: "1px", background: PL.green, opacity: 0.2 }} />
              <div className="h-1.5 w-1.5 rounded-full" style={{ background: PL.gold, opacity: 0.6 }} />
              <div style={{ width: "32px", height: "1px", background: PL.green, opacity: 0.2 }} />
            </div>

            <p style={{ fontFamily: serif, fontSize: "16px", fontWeight: 600, color: PL.green }}>
              {companyName}
            </p>

            <div className="flex flex-col items-center gap-1.5 text-xs" style={{ color: PL.textMuted }}>
              <div className="flex items-center gap-1.5">
                <MapPin size={11} style={{ color: PL.green, opacity: 0.7 }} />
                <span>Rua Cascadura, 380 — Botafogo, Ribeirão das Neves / MG</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Phone size={11} style={{ color: PL.green, opacity: 0.7 }} />
                <a href={`tel:${WHATSAPP}`} style={{ color: PL.green }}>{WHATSAPP_DISPLAY}</a>
              </div>
              <div className="flex items-center gap-1.5">
                <Instagram size={11} style={{ color: PL.green, opacity: 0.7 }} />
                <a href="https://instagram.com/espacolamonie" target="_blank" rel="noreferrer" style={{ color: PL.green }}>@espacolamonie</a>
              </div>
            </div>

            <p style={{ fontSize: "10px", color: PL.textLight, marginTop: "8px" }}>
              Acesso seguro · Link exclusivo
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}

export { PL, serif, sans };
