import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Instagram, Play, Heart, ExternalLink } from "lucide-react";
import { track } from "@/lib/track";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const IG_HANDLE = "espacolamonie";

interface IgPost {
  id: string;
  permalink: string;
  thumb: string | null;
  caption: string;
  is_reel: boolean;
  likes: number;
  comments: number;
  timestamp: string | null;
}

/**
 * Posts recentes do Instagram, servidos pela edge function `portfolio-instagram`
 * (Windsor.ai no servidor, com cache de 6h — a chave nunca chega ao navegador).
 */
export function useInstagramPosts() {
  return useQuery({
    queryKey: ["instagram_posts_public"],
    staleTime: 1000 * 60 * 30,
    retry: 1,
    queryFn: async (): Promise<IgPost[]> => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/portfolio-instagram`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
        body: "{}",
      });
      if (!res.ok) return [];
      const data = await res.json().catch(() => ({}));
      return Array.isArray(data?.posts) ? data.posts : [];
    },
  });
}

/** "há 3 dias" — recência é parte da prova: mostra que o espaço está ativo. */
function relTime(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff) || diff < 0) return "";
  const d = Math.floor(diff / 86400000);
  if (d === 0) return "hoje";
  if (d === 1) return "ontem";
  if (d < 7) return `há ${d} dias`;
  if (d < 30) return `há ${Math.floor(d / 7)} sem`;
  if (d < 365) return `há ${Math.floor(d / 30)} meses`;
  return `há ${Math.floor(d / 365)} anos`;
}


/**
 * Miniatura do post.
 *
 * As URLs de imagem do Instagram vêm assinadas e expiram. Quando isso acontece
 * o `alt` vazaria por cima do layout e a grade pareceria quebrada — então em
 * caso de falha trocamos por um marcador discreto, sem alt visível.
 */
function IgThumb({ src, caption }: { src: string | null; caption: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: `${PL.green}0D`, color: PL.greenLight }}>
        <Instagram size={22} />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={caption ? caption.slice(0, 60) : "Evento no Espaço Lamoniê"}
      loading="lazy" decoding="async"
      onError={() => setFailed(true)}
      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
    />
  );
}

/**
 * Eventos reais acontecendo no espaço, direto do Instagram.
 *
 * Fica na tela de valores, onde dois terços das pessoas desistiam: o preço
 * sozinho não responde "vale a pena?", mas festa de verdade acontecendo ali
 * responde. Como o Instagram é bem mais movimentado que o acervo de fotos do
 * site, esta seção se renova sozinha a cada post.
 *
 * De propósito NÃO é um widget de perfil com avatar, contagem de seguidores e
 * botão "Seguir": no meio de um funil isso é um vazamento — convida a pessoa a
 * sair para o Instagram e não voltar. Aqui as fotos são prova social, abrem em
 * aba nova e o fluxo de reserva continua intacto atrás.
 */
export default function InstagramProof({ compact = false }: { compact?: boolean }) {
  const { data: posts = [], isLoading } = useInstagramPosts();

  if (isLoading) {
    return (
      <div style={{ display: "flex", gap: 9, overflow: "hidden" }} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: 132, height: 132, borderRadius: 14, background: PL.border, flexShrink: 0, opacity: 0.5 }} />
        ))}
      </div>
    );
  }

  // Sem posts (Windsor fora do ar, plano estourado, conta desconectada) a
  // seção some inteira em vez de deixar um buraco no meio do funil.
  if (!posts.length) return null;

  const shown = posts.slice(0, compact ? 6 : 9);

  return (
    <section style={{ fontFamily: sans }} aria-label="Eventos recentes no Instagram">
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 11 }}>
        <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green, display: "flex", alignItems: "center", gap: 8 }}>
          <Instagram size={16} color={PL.gold} /> Eventos reais aqui
        </p>
        <a
          href={`https://instagram.com/${IG_HANDLE}`} target="_blank" rel="noopener noreferrer"
          onClick={() => track("instagram_profile_click")}
          style={{ fontSize: 12, color: PL.textMuted, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}
        >
          @{IG_HANDLE} <ExternalLink size={11} />
        </a>
      </div>

      {/* Faixa horizontal: mostra volume sem alongar a página. */}
      <div
        style={{
          display: "flex", gap: 9, overflowX: "auto", paddingBottom: 6,
          scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch",
          scrollbarWidth: "none", marginInline: -2, paddingInline: 2,
        }}
      >
        {shown.map((p) => (
          <motion.a
            key={p.id}
            href={p.permalink} target="_blank" rel="noopener noreferrer"
            onClick={() => track("instagram_post_click")}
            whileTap={{ scale: 0.97 }}
            title={p.caption ? p.caption.slice(0, 120) : "Ver no Instagram"}
            style={{
              position: "relative", width: 132, height: 132, flexShrink: 0, borderRadius: 14,
              overflow: "hidden", background: "#E8E6E0", scrollSnapAlign: "start", display: "block",
              border: `1px solid ${PL.border}`,
            }}
          >
            <IgThumb src={p.thumb} caption={p.caption} />

            {p.is_reel && (
              <span style={{ position: "absolute", top: 7, right: 7, background: "rgba(9,18,14,.6)", borderRadius: 7, padding: 4, display: "grid", placeItems: "center" }}>
                <Play size={12} color="#fff" fill="#fff" />
              </span>
            )}

            {/* Rodapé com curtidas e recência — a prova social concreta. */}
            {(p.likes > 0 || p.timestamp) && (
              <span
                style={{
                  position: "absolute", left: 0, right: 0, bottom: 0, padding: "16px 8px 6px",
                  background: "linear-gradient(180deg, transparent, rgba(9,18,14,.78))",
                  color: "#fff", fontSize: 10.5, display: "flex", alignItems: "center",
                  justifyContent: "space-between", gap: 6,
                }}
              >
                {p.likes > 0 ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Heart size={10} fill="#fff" /> {p.likes.toLocaleString("pt-BR")}
                  </span>
                ) : <span />}
                <span style={{ color: "rgba(255,255,255,.8)" }}>{relTime(p.timestamp)}</span>
              </span>
            )}
          </motion.a>
        ))}
      </div>

      <p style={{ fontSize: 11.5, color: PL.textLight, marginTop: 7 }}>
        Arraste para ver mais · toque para abrir no Instagram
      </p>
    </section>
  );
}
