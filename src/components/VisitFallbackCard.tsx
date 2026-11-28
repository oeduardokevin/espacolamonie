import { MessageCircle, CalendarClock } from "lucide-react";
import { waLink, VISIT_RULES } from "@/lib/venueInfo";
import { track } from "@/lib/track";

const PL = {
  green: "#1F4D3A", gold: "#C9A84C", white: "#FFFFFF",
  text: "#111827", textMuted: "#6B7280", border: "#EDE9E3", cream: "#F5EFDF",
};
const sans = "'Poppins', sans-serif";

export interface VisitContext {
  eventType?: string;
  guests?: number | null;
  interestDate?: string;
}

function fmtDate(dISO?: string): string {
  if (!dISO) return "";
  const [y, m, d] = dISO.split("-").map(Number);
  if (!y || !m || !d) return dISO;
  const meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return `${d} de ${meses[m - 1]} de ${y}`;
}

/**
 * Saída para quem não consegue vir na quarta-feira.
 *
 * As visitas acontecem só às quartas, mas recusar a pessoa aí seria perder o
 * lead mais qualificado do funil — alguém que já quer conhecer o espaço.
 * Em vez de um beco sem saída, abre o WhatsApp com o contexto já escrito
 * (evento, data de interesse, convidados) para o atendimento verificar uma
 * exceção.
 */
export default function VisitFallbackCard({ ctx = {}, compact = false }: { ctx?: VisitContext; compact?: boolean }) {
  function open() {
    const linhas = [
      "Olá! Vim pelo site do Espaço Lamoniê. 💚",
      "",
      `Não consigo visitar na ${VISIT_RULES.weekdayLabel} — podemos ver outro dia?`,
    ];
    if (ctx.eventType) linhas.push(`• Evento: ${ctx.eventType}`);
    if (ctx.interestDate) linhas.push(`• Data de interesse: ${fmtDate(ctx.interestDate)}`);
    if (ctx.guests) linhas.push(`• Convidados: ${ctx.guests}`);
    track("visit_fallback_click");
    window.open(waLink(linhas.join("\n")), "_blank", "noopener,noreferrer");
  }

  return (
    <button
      onClick={open}
      style={{
        width: "100%", textAlign: "left", cursor: "pointer", fontFamily: sans,
        display: "flex", alignItems: "center", gap: 13,
        padding: compact ? "13px 15px" : "15px 17px",
        borderRadius: 16, background: PL.cream, border: `1px solid ${PL.gold}44`,
      }}
    >
      <span
        style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          background: `${PL.gold}2E`, display: "grid", placeItems: "center",
        }}
      >
        <CalendarClock size={20} color="#8A6D22" />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: "#5C4B1E" }}>
          Não consegue na {VISIT_RULES.weekdayLabel}?
        </span>
        <span style={{ display: "block", fontSize: 12.5, color: "#7A6533", marginTop: 2, lineHeight: 1.4 }}>
          Fale com a gente que verificamos outra data para você.
        </span>
      </span>
      <MessageCircle size={19} color="#8A6D22" style={{ flexShrink: 0 }} />
    </button>
  );
}
