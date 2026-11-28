import { useEffect } from "react";
import { motion } from "framer-motion";
import {
  X, Check, Clock, Home as HomeIcon, Sun, Waves, Flame, Trees,
  ChefHat, Music, ChevronRight, Info,
} from "lucide-react";
import { INCLUDES, INCLUDES_HIGHLIGHTS, EVENT_TIMES, PURPOSE_NOTE } from "@/lib/venueInfo";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3", cream: "#F5EFDF",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

const ICONS: Record<string, typeof Waves> = {
  waves: Waves, flame: Flame, trees: Trees, home: HomeIcon, chef: ChefHat, music: Music,
};

/**
 * Resumo do que está incluso, na tela de valores.
 *
 * Antes a lista inteira (15 itens) ficava aberta bem no ponto em que a pessoa
 * decide se o valor vale — empurrando o botão de continuar para muito abaixo da
 * dobra. Aqui ficam só os seis itens que sustentam o preço, escaneáveis de
 * relance, com a lista completa a um toque. Nada foi escondido: custo
 * inesperado é a maior causa de abandono, então a taxa de gás e as regras
 * continuam a um clique, dentro do modal.
 */
export function IncludesSummary({ onOpen }: { onOpen: () => void }) {
  return (
    <div style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 20, padding: 18, fontFamily: sans }}>
      <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green, marginBottom: 13, display: "flex", alignItems: "center", gap: 8 }}>
        <span aria-hidden="true">🌿</span> O que está incluso
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
        {INCLUDES_HIGHLIGHTS.map(({ icon, label }) => {
          const Icon = ICONS[icon] ?? Check;
          return (
            <div
              key={label}
              style={{
                display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: PL.text,
                background: PL.bg, borderRadius: 12, padding: "10px 11px", lineHeight: 1.25,
              }}
            >
              <Icon size={16} color={PL.greenLight} style={{ flexShrink: 0 }} />
              <span>{label}</span>
            </div>
          );
        })}
      </div>

      <button
        onClick={onOpen}
        style={{
          marginTop: 12, width: "100%", height: 46, borderRadius: 13, cursor: "pointer",
          border: `1.5px solid ${PL.green}33`, background: `${PL.green}0A`, color: PL.green,
          fontWeight: 700, fontSize: 13.5, fontFamily: sans,
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7,
        }}
      >
        Ver os {INCLUDES.length} itens inclusos e as regras
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

/** Modal com a lista completa, horários, regras de uso e finalidade do espaço. */
export default function IncludesSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}
      role="dialog" aria-modal="true" aria-label="O que está incluso"
      style={{ position: "fixed", inset: 0, zIndex: 88, background: "rgba(17,24,39,.55)", display: "grid", placeItems: "end center", fontFamily: sans }}
    >
      <motion.div
        initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: PL.white, width: "100%", maxWidth: 640, maxHeight: "88dvh",
          borderRadius: "24px 24px 0 0", display: "flex", flexDirection: "column", overflow: "hidden",
        }}
      >
        {/* Cabeçalho fixo */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 18px 12px", borderBottom: `1px solid ${PL.border}`, flexShrink: 0 }}>
          <p style={{ fontFamily: serif, fontSize: 18, fontWeight: 700, color: PL.green }}>O que está incluso</p>
          <button
            onClick={onClose} aria-label="Fechar"
            style={{ border: "none", background: "#F2F4F1", width: 34, height: 34, borderRadius: 999, display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}
          >
            <X size={17} color={PL.text} />
          </button>
        </div>

        {/* Conteúdo rolável */}
        <div style={{ overflowY: "auto", padding: "16px 18px 8px", WebkitOverflowScrolling: "touch" }}>
          <div style={{ display: "grid", gap: 9 }}>
            {INCLUDES.map((it, i) => (
              <div key={i} style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 13.5, color: PL.text, lineHeight: 1.45 }}>
                <Check size={15} color={PL.greenLight} style={{ marginTop: 2, flexShrink: 0 }} /> {it}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${PL.border}` }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: PL.green, marginBottom: 9, display: "flex", alignItems: "center", gap: 7 }}>
              <Clock size={15} /> Horários disponíveis (12h de uso)
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {EVENT_TIMES.map((t) => (
                <div key={t.value} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, color: PL.text, background: PL.bg, borderRadius: 10, padding: "9px 10px" }}>
                  <Clock size={13} color={PL.greenLight} /> {t.label}
                </div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: PL.textMuted, marginTop: 8 }}>Você escolhe o horário na hora de fechar o contrato.</p>
          </div>

          <div style={{ display: "flex", gap: 16, marginTop: 14, paddingTop: 14, borderTop: `1px solid ${PL.border}`, flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: PL.textMuted }}><HomeIcon size={14} /> Sem dormitórios</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: PL.textMuted }}><Sun size={14} /> Uso diurno</span>
          </div>

          <div style={{ marginTop: 16, background: PL.cream, borderRadius: 16, padding: 16 }}>
            <p style={{ fontSize: 12.5, fontWeight: 700, color: "#5C4B1E", display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
              <Info size={14} /> Sobre a finalidade do espaço
            </p>
            <p style={{ fontSize: 13, color: "#5C4B1E", lineHeight: 1.6 }}>{PURPOSE_NOTE}</p>
          </div>
        </div>

        {/* Rodapé fixo */}
        <div style={{ padding: "12px 18px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${PL.border}`, flexShrink: 0 }}>
          <button
            onClick={onClose}
            style={{
              width: "100%", height: 48, borderRadius: 14, border: "none", cursor: "pointer",
              background: PL.green, color: "#fff", fontWeight: 700, fontSize: 14.5, fontFamily: sans,
            }}
          >
            Entendi, voltar
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
