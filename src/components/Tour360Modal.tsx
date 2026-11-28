import { lazy, Suspense, useEffect } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { X, Loader2, Move3d, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { portfolioUrl } from "@/lib/portfolio";
import { track } from "@/lib/track";

const Pano360 = lazy(() => import("@/components/Pano360"));

const PL = {
  green: "#1F4D3A", gold: "#C9A84C", white: "#FFFFFF",
  textMuted: "#6B7280", border: "#EDE9E3",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

export interface Pano { url: string; title: string }

/** Linha de portfolio_media relevante para o tour. */
interface PanoRow {
  file_path: string;
  title: string | null;
  category: string | null;
  sort_order: number | null;
}

/**
 * Panoramas 360° publicados no CRM (Portfólio → Mídias, marcados is_360).
 * Compartilhado entre o card da galeria e o modal, com cache do React Query
 * para não repetir a consulta a cada abertura.
 */
export function usePanos360() {
  return useQuery({
    queryKey: ["panos360"],
    staleTime: 1000 * 60 * 30,
    queryFn: async (): Promise<Pano[]> => {
      const { data } = await supabase
        .from("portfolio_media")
        .select("file_path, title, category, sort_order")
        .eq("is_360", true)
        .eq("visible", true)
        .order("sort_order", { ascending: true })
        .overrideTypes<PanoRow[]>();
      return (data ?? []).map((row) => ({
        url: portfolioUrl(row.file_path),
        title: row.title || row.category || "Tour virtual",
      }));
    },
  });
}

/**
 * Tour virtual em 360°. Fica sobre o fluxo de reserva — a pessoa "anda" pelo
 * espaço e volta exatamente de onde saiu, sem perder a data selecionada.
 * O CTA vive dentro do modal: quem acabou de ver o espaço é quem está mais perto
 * de reservar.
 */
export default function Tour360Modal({
  panos, index, onIndex, onClose, onReserve,
}: {
  panos: Pano[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onReserve?: () => void;
}) {
  const pano = panos[index];

  // 30 segundos dentro do tour = interesse real, não curiosidade.
  useEffect(() => {
    const t = setTimeout(() => track("tour360_complete"), 30_000);
    return () => clearTimeout(t);
  }, []);

  // Trava o scroll do fundo e fecha no Esc.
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
      role="dialog" aria-modal="true" aria-label="Tour virtual 360 graus"
      style={{
        position: "fixed", inset: 0, zIndex: 95, background: "rgba(9,18,14,.95)",
        display: "flex", flexDirection: "column", fontFamily: sans,
      }}
    >
      {/* Cabeçalho */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", flexShrink: 0 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: "#fff", lineHeight: 1.2 }}>Tour virtual 360°</p>
          <p style={{ fontSize: 12, color: "rgba(255,255,255,.62)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {pano?.title}
          </p>
        </div>
        <button
          onClick={onClose} aria-label="Fechar tour"
          style={{
            border: "none", background: "rgba(255,255,255,.14)", width: 38, height: 38,
            borderRadius: 999, display: "grid", placeItems: "center", cursor: "pointer",
            color: "#fff", flexShrink: 0,
          }}
        >
          <X size={19} />
        </button>
      </div>

      {/* Visualizador */}
      <div style={{ flex: 1, minHeight: 0, position: "relative", background: "#0B1410" }}>
        {pano ? (
          <Suspense
            fallback={
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
                <Loader2 className="animate-spin" size={28} color={PL.gold} />
              </div>
            }
          >
            <Pano360 key={pano.url} src={pano.url} />
          </Suspense>
        ) : (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "rgba(255,255,255,.6)", fontSize: 13 }}>
            Tour indisponível no momento.
          </div>
        )}

        {/* Dica de uso — some sozinha depois da primeira interação do usuário */}
        <div
          style={{
            position: "absolute", left: "50%", bottom: 14, transform: "translateX(-50%)",
            display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 14px",
            borderRadius: 999, background: "rgba(9,18,14,.72)", backdropFilter: "blur(8px)",
            color: "rgba(255,255,255,.85)", fontSize: 11.5, whiteSpace: "nowrap", pointerEvents: "none",
          }}
        >
          <Move3d size={13} color={PL.gold} /> Arraste para olhar em volta
        </div>
      </div>

      {/* Alternar entre ambientes */}
      {panos.length > 1 && (
        <div style={{ display: "flex", gap: 8, padding: "12px 16px 0", justifyContent: "center", flexWrap: "wrap", flexShrink: 0 }}>
          {panos.map((p, i) => (
            <button
              key={p.url}
              onClick={() => onIndex(i)}
              aria-pressed={i === index}
              style={{
                padding: "7px 14px", borderRadius: 999, cursor: "pointer", fontSize: 12.5, fontWeight: 600,
                fontFamily: sans, transition: "all .18s",
                border: `1.5px solid ${i === index ? PL.gold : "rgba(255,255,255,.22)"}`,
                background: i === index ? PL.gold : "transparent",
                color: i === index ? "#2C2408" : "rgba(255,255,255,.8)",
              }}
            >
              {p.title}
            </button>
          ))}
        </div>
      )}

      {/* CTA — o momento de maior interesse do funil inteiro */}
      {onReserve && (
        <div style={{ padding: "14px 16px calc(16px + env(safe-area-inset-bottom))", flexShrink: 0 }}>
          <button
            onClick={() => { track("tour360_reserve"); onReserve(); }}
            style={{
              width: "100%", maxWidth: 420, margin: "0 auto", height: 52, borderRadius: 15, border: "none",
              cursor: "pointer", background: `linear-gradient(135deg, ${PL.gold} 0%, #B08D3C 100%)`,
              color: "#2C2408", fontWeight: 700, fontSize: 15, fontFamily: sans,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 9,
              boxShadow: "0 12px 30px -14px rgba(201,168,76,.8)",
            }}
          >
            Gostei — reservar esta data <ArrowRight size={17} />
          </button>
        </div>
      )}
    </motion.div>
  );
}

/** Card de entrada do tour, usado como primeiro item da galeria de fotos. */
export function Tour360Card({ cover, onOpen }: { cover: string; onOpen: () => void }) {
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={onOpen}
      style={{
        position: "relative", width: "100%", height: 120, borderRadius: 14, overflow: "hidden",
        border: "none", padding: 0, cursor: "pointer", background: "#0B1410", display: "block",
      }}
    >
      <img src={cover} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.62 }} />
      <span
        style={{
          position: "absolute", inset: 0, display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center", gap: 7, color: "#fff",
        }}
      >
        <span style={{ width: 38, height: 38, borderRadius: 999, background: "rgba(201,168,76,.94)", display: "grid", placeItems: "center" }}>
          <Move3d size={19} color="#2C2408" />
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, fontFamily: sans, letterSpacing: ".02em" }}>Tour 360°</span>
      </span>
    </motion.button>
  );
}
