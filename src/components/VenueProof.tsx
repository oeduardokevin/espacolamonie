import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Move3d, Quote, PartyPopper, Trees, ShieldCheck, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { EVENTS_HELD } from "@/lib/venueInfo";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  white: "#FFFFFF", text: "#111827", textMuted: "#6B7280", border: "#EDE9E3", bg: "#FAF8F4",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

/**
 * Prova social na tela de valores — o ponto onde o funil mais perde gente
 * (dois terços de quem vê o preço saía sem seguir adiante). O preço sozinho
 * não responde "isso vale a pena?"; estes três blocos respondem.
 */

/** Números verificáveis do espaço. Nada aqui é estimativa de marketing. */
const FACTS = [
  { icon: PartyPopper, value: `${EVENTS_HELD}+`, label: "eventos realizados" },
  { icon: Trees, value: "520m²", label: "de área total" },
  { icon: ShieldCheck, value: "12h", label: "de uso incluídas" },
];

export function TrustBar() {
  return (
    <div
      style={{
        display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1,
        background: PL.border, borderRadius: 16, overflow: "hidden",
        border: `1px solid ${PL.border}`, fontFamily: sans,
      }}
    >
      {FACTS.map(({ icon: Icon, value, label }) => (
        <div key={label} style={{ background: PL.white, padding: "13px 8px", textAlign: "center" }}>
          <Icon size={17} color={PL.greenLight} style={{ margin: "0 auto 5px" }} />
          <p style={{ fontFamily: serif, fontSize: 19, fontWeight: 800, color: PL.green, lineHeight: 1.1 }}>{value}</p>
          <p style={{ fontSize: 10.5, color: PL.textMuted, marginTop: 2, lineHeight: 1.3 }}>{label}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * Convite para o tour 360°, posicionado logo abaixo do valor.
 * É onde estão as pessoas decidindo se o espaço vale o preço.
 */
export function Tour360Invite({ onOpen }: { onOpen: () => void }) {
  return (
    <motion.button
      whileTap={{ scale: 0.985 }}
      onClick={onOpen}
      style={{
        width: "100%", textAlign: "left", cursor: "pointer", fontFamily: sans,
        display: "flex", alignItems: "center", gap: 13, padding: 16, borderRadius: 18,
        background: `linear-gradient(135deg, ${PL.green} 0%, #17402F 100%)`,
        border: "none", color: "#fff", boxShadow: "0 12px 28px -14px rgba(31,77,58,.55)",
      }}
    >
      <span
        style={{
          width: 46, height: 46, borderRadius: 13, flexShrink: 0,
          background: "rgba(201,168,76,.18)", display: "grid", placeItems: "center",
        }}
      >
        <Move3d size={22} color={PL.gold} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15.5, fontWeight: 700 }}>Faça o tour virtual 360°</span>
        <span style={{ display: "block", fontSize: 12.5, color: "#CFE3D7", marginTop: 2, lineHeight: 1.4 }}>
          Ande pelo espaço agora, sem sair da sua data.
        </span>
      </span>
      <span
        style={{
          fontSize: 10, fontWeight: 800, letterSpacing: ".04em", padding: "4px 9px",
          borderRadius: 7, background: PL.gold, color: "#2C2408", flexShrink: 0,
        }}
      >
        360°
      </span>
    </motion.button>
  );
}

interface Testimonial { id: string; author: string; text: string; rating: number | null }

/**
 * Depoimentos cadastrados no CRM (Portfólio → Depoimentos).
 * Enquanto não houver nenhum publicado, o bloco simplesmente não aparece —
 * melhor um espaço vazio do que elogio inventado.
 */
export function Testimonials() {
  const { data = [] } = useQuery({
    queryKey: ["portfolio_testimonials_public"],
    staleTime: 1000 * 60 * 30,
    queryFn: async (): Promise<Testimonial[]> => {
      const { data } = await supabase
        .from("portfolio_testimonials")
        .select("id, author, text, rating")
        .eq("visible", true)
        .order("sort_order", { ascending: true })
        .limit(3);
      return (data ?? []) as Testimonial[];
    },
  });

  if (!data.length) return null;

  return (
    <div style={{ fontFamily: sans }}>
      <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green, marginBottom: 11, display: "flex", alignItems: "center", gap: 8 }}>
        <Quote size={16} color={PL.gold} /> Quem já celebrou aqui
      </p>
      <div style={{ display: "grid", gap: 10 }}>
        {data.map((t) => (
          <figure
            key={t.id}
            style={{ margin: 0, background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 16, padding: "15px 17px" }}
          >
            <blockquote style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: PL.text }}>
              “{t.text}”
            </blockquote>
            <figcaption style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: PL.textMuted, marginTop: 9 }}>
              <b style={{ color: PL.green }}>{t.author}</b>
              {t.rating ? (
                <span aria-label={`${t.rating} de 5`} style={{ display: "inline-flex", gap: 1 }}>
                  {Array.from({ length: Math.min(5, Math.round(t.rating)) }, (_, i) => (
                    <Star key={i} size={11} color={PL.gold} fill={PL.gold} />
                  ))}
                </span>
              ) : null}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
