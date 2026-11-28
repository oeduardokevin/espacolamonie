import { motion } from "framer-motion";
import { ArrowUpRight, Star } from "lucide-react";
import { track } from "@/lib/track";

const PL = {
  green: "#1F4D3A", gold: "#C9A84C",
  white: "#FFFFFF", text: "#111827", textMuted: "#6B7280", border: "#EDE9E3", bg: "#FAF8F4",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

/**
 * Busca que abre a ficha do Espaço Lamoniê no Google Maps — nome + cidade,
 * para cair no perfil da empresa (com nota e avaliações) e não só no endereço.
 */
const PLACE_QUERY = "Espaço Lamoniê, Ribeirão das Neves - MG";
const q = encodeURIComponent(PLACE_QUERY);
const REVIEWS_URL = `https://www.google.com/maps/search/?api=1&query=${q}`;
const EMBED_URL = `https://www.google.com/maps?q=${q}&z=16&output=embed`;

/** "G" do Google, para identificar de onde vêm as avaliações. */
function GoogleMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/**
 * Avaliações reais do Google Maps.
 *
 * Substitui os depoimentos escritos à mão e os posts do Instagram: a nota e
 * os comentários vêm direto da ficha pública no Google, que o cliente pode
 * conferir sozinho — por isso mostramos o mapa ao vivo (o próprio Google
 * exibe a nota na ficha) e um botão para ler todas as avaliações lá.
 * Nada é copiado nem fixado aqui, então nunca fica desatualizado.
 */
export default function GoogleReviews() {
  return (
    <section
      aria-labelledby="google-reviews-title"
      style={{
        background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 20,
        overflow: "hidden", fontFamily: sans,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "15px 16px 13px" }}>
        <span style={{ width: 42, height: 42, borderRadius: 12, background: PL.bg, display: "grid", placeItems: "center", flexShrink: 0 }}>
          <GoogleMark />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="google-reviews-title" style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green, lineHeight: 1.2 }}>
            Avaliações no Google
          </h2>
          <p style={{ fontSize: 12.5, color: PL.textMuted, marginTop: 2, display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ display: "inline-flex", gap: 1 }} aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => <Star key={i} size={12} fill={PL.gold} color={PL.gold} />)}
            </span>
            O que nossos clientes dizem
          </p>
        </div>
      </div>

      {/* Ficha ao vivo do Google Maps: a nota aparece no cartão do próprio mapa. */}
      <div style={{ height: 190, background: PL.bg, borderTop: `1px solid ${PL.border}`, borderBottom: `1px solid ${PL.border}` }}>
        <iframe
          title="Espaço Lamoniê no Google Maps"
          src={EMBED_URL}
          width="100%" height="100%" loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          style={{ border: 0, display: "block" }}
        />
      </div>

      <motion.a
        whileTap={{ scale: 0.98 }}
        href={REVIEWS_URL} target="_blank" rel="noopener noreferrer"
        onClick={() => track("google_reviews_click")}
        style={{
          margin: 14, height: 48, borderRadius: 14, background: PL.green, color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          fontWeight: 700, fontSize: 14, textDecoration: "none",
        }}
      >
        Ler as avaliações no Google <ArrowUpRight size={17} />
      </motion.a>
    </section>
  );
}
