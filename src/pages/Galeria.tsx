import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, MessageCircle, Calendar, X, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import Pano360 from "@/components/Pano360";
import {
  PORTFOLIO_CATEGORIES, portfolioUrl,
  type PortfolioMedia, type PortfolioSettings,
} from "@/lib/portfolio";

// ── Paleta (mesma identidade visual do site) ──
const C = {
  green: "#1F4D3A", gold: "#C9A84C",
  cream: "#F4EFE2", bg: "#FAF8F4", ink: "#20241C",
  muted: "#6B7263", line: "#E7E1D4", white: "#FFFFFF",
};
const WHATSAPP_DEFAULT = "5531996703686";

// ── Fallback estático (caso a galeria do admin ainda não tenha sido configurada) ──
const FALLBACK: { url: string; category: string }[] = [
  ...["externa-1", "externa-2", "externa-3", "externa-4", "externa-5", "externa-6"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Área externa gramada" })),
  ...["interna-1", "interna-2", "interna-3", "interna-4"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Área interna/coberta" })),
  ...["noiva-1", "noiva-2", "noiva-3"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Suíte da noiva" })),
  ...["piscina-1", "piscina-2", "piscina-3"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Piscina" })),
  ...["gourmet-1", "gourmet-2"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Área gourmet" })),
];

function waLink(phone: string, text?: string) {
  const d = (phone || "").replace(/\D/g, "");
  const full = d.length <= 11 ? `55${d}` : d;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/**
 * Página somente com FOTOS + TOUR 360°, pensada para ser enviada como link
 * avulso (WhatsApp etc.) sem o restante do site (valores, depoimentos, FAQ...).
 * Usa exatamente a mesma fonte de dados e categorias do portfólio principal
 * (tabelas portfolio_settings / portfolio_media), então qualquer foto ou
 * vídeo adicionado pelo admin aparece aqui automaticamente também.
 */
export default function Galeria() {
  const [settings, setSettings] = useState<PortfolioSettings | null>(null);
  const [media, setMedia] = useState<PortfolioMedia[]>([]);
  const [mediaConfigured, setMediaConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  const [activeCat, setActiveCat] = useState<string>("Todos");
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [cols, setCols] = useState(typeof window !== "undefined" && window.innerWidth <= 640 ? 2 : typeof window !== "undefined" && window.innerWidth <= 1024 ? 3 : 4);

  useEffect(() => {
    const db = supabase as any;
    (async () => {
      const [s, m] = await Promise.all([
        db.from("portfolio_settings").select("*").limit(1).maybeSingle(),
        db.from("portfolio_media").select("*").order("sort_order", { ascending: true }),
      ]);
      setSettings((s.data as any) || null);
      const allMedia = (m.data as any[]) || [];
      setMediaConfigured(allMedia.length > 0);
      setMedia(allMedia.filter((item) => item.visible));
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    const onResize = () => setCols(window.innerWidth <= 640 ? 2 : window.innerWidth <= 1024 ? 3 : 4);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const whatsapp = settings?.whatsapp || WHATSAPP_DEFAULT;
  const addressText = settings?.address || "Rua Cascadura, 380 — Ribeirão das Neves, MG";

  const panos = media.filter((m) => (m as any).is_360).map((p) => ({ url: portfolioUrl(p.file_path), title: p.title, category: p.category }));
  const dbPhotos = media.filter((m) => m.media_type === "photo" && !(m as any).is_360).map((p) => ({ url: portfolioUrl(p.file_path), category: p.category, title: p.title }));
  const allPhotos = mediaConfigured ? dbPhotos : FALLBACK;

  const cats = useMemo(() => {
    const present = PORTFOLIO_CATEGORIES.filter((c) => allPhotos.some((p) => p.category === c));
    return ["Todos", ...present];
  }, [allPhotos]);
  const filtered = activeCat === "Todos" ? allPhotos : allPhotos.filter((p) => p.category === activeCat);
  const photoColumns = useMemo(() => {
    const columns: { p: any; i: number }[][] = Array.from({ length: cols }, () => []);
    filtered.forEach((p, i) => columns[i % cols].push({ p, i }));
    if (cols > 1 && filtered.length > cols) {
      const lastCol = (filtered.length - 1) % cols;
      if (lastCol !== 0) { const moved = columns[lastCol].pop(); if (moved) columns[0].push(moved); }
    }
    return columns;
  }, [filtered, cols]);

  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      if (e.key === "ArrowRight") setLightbox((i) => (i === null ? i : (i + 1) % filtered.length));
      if (e.key === "ArrowLeft") setLightbox((i) => (i === null ? i : (i - 1 + filtered.length) % filtered.length));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, filtered.length]);

  return (
    <div className="gl-root">
      <style>{CSS}</style>

      {/* ── HEADER (simples, sem menu — página feita para ser enviada isolada) ── */}
      <header className="gl-nav">
        <div className="gl-nav-inner">
          <a href="/" className="gl-brand">Espaço <span>Lamoniê</span></a>
          <a href={waLink(whatsapp, "Olá! Vi as fotos do Espaço Lamoniê e gostaria de mais informações.")} target="_blank" rel="noreferrer" className="gl-nav-cta">
            <MessageCircle size={15} /> WhatsApp
          </a>
        </div>
      </header>

      {/* ── TÍTULO ── */}
      <section className="gl-hero">
        <p className="gl-eyebrow">Fotos & Tour virtual</p>
        <h1 className="gl-title">Conheça o Espaço Lamoniê</h1>
        <span className="gl-leaf">❦</span>
        <p className="gl-sub">Dê uma volta pelo nosso espaço: fotos de cada ambiente e um tour virtual 360° — como se você já estivesse aqui.</p>
      </section>

      {loading ? (
        <div className="gl-loading"><Loader2 size={28} className="spin" /></div>
      ) : (
        <>
          {/* ── FOTOS ── */}
          <section className="gl-section">
            <div className="gl-container">
              <div className="gl-chips">
                {cats.map((c) => (
                  <button key={c} className={`gl-chip ${activeCat === c ? "on" : ""}`} onClick={() => setActiveCat(c)}>{c}</button>
                ))}
              </div>
              {filtered.length === 0 ? <p className="gl-empty">Fotos em breve.</p> : (
                <div className="gl-masonry">
                  {photoColumns.map((col, c) => (
                    <div className="gl-mcol" key={c}>
                      {col.map(({ p, i }) => (
                        <button key={i} className="gl-tile" onClick={() => setLightbox(i)}>
                          <img src={p.url} alt={(p as any).title || p.category} loading="lazy" />
                          <span className="gl-tile-tag">{p.category}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* ── TOUR 360° ── */}
          {panos.length > 0 && (
            <section className="gl-section tint">
              <div className="gl-container">
                <div className="gl-head">
                  <p className="gl-eyebrow">Olhe em volta, como se estivesse aqui</p>
                  <h2 className="gl-title sm">Tour virtual 360°</h2>
                  <span className="gl-leaf">❦</span>
                </div>
                <p className="gl-pano-hint">Arraste para girar · role para dar zoom · toque no ⛶ para tela cheia</p>
                <div className={`gl-panos ${panos.length === 1 ? "one" : ""}`}>
                  {panos.map((p, i) => (
                    <div className="gl-pano" key={i}>
                      <div className="gl-pano-view"><Pano360 src={p.url} /></div>
                      <span className="gl-pano-label">{p.title || p.category}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* ── CTA ── */}
          <section className="gl-cta">
            <p className="gl-cta-text">Gostou do que viu? Vem conhecer pessoalmente.</p>
            <div className="gl-cta-actions">
              <a className="gl-btn gold" href="/agendar-visita"><Calendar size={16} /> Agendar visita</a>
              <a className="gl-btn wa" href={waLink(whatsapp, "Olá! Vi as fotos do Espaço Lamoniê e gostaria de mais informações.")} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Falar no WhatsApp</a>
            </div>
            <a className="gl-full-link" href="/">Ver o site completo (valores, depoimentos e mais) →</a>
          </section>
        </>
      )}

      {/* ── RODAPÉ ── */}
      <footer className="gl-footer">
        <p className="gl-foot-brand">Espaço Lamoniê</p>
        <p className="gl-foot-addr"><MapPin size={14} /> {addressText}</p>
        <p className="gl-foot-copy">© {new Date().getFullYear()} Espaço Lamoniê</p>
      </footer>

      {/* ── WhatsApp flutuante ── */}
      <a className="gl-fab" href={waLink(whatsapp, "Olá! Vi as fotos do Espaço Lamoniê e gostaria de mais informações.")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={26} /></a>

      {/* ── Lightbox ── */}
      {lightbox !== null && filtered[lightbox] && (
        <div className="gl-lb" onClick={() => setLightbox(null)}>
          <button className="gl-lb-close" onClick={() => setLightbox(null)} aria-label="Fechar"><X size={20} /></button>
          <AnimatePresence mode="wait" initial={false}>
            <motion.img
              key={lightbox}
              src={filtered[lightbox].url}
              alt=""
              className="gl-lb-img"
              onClick={(e) => e.stopPropagation()}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.25}
              onDragEnd={(_e, info) => {
                const dx = info.offset.x, vx = info.velocity.x;
                if (dx < -70 || vx < -450) setLightbox((i) => (i! + 1) % filtered.length);
                else if (dx > 70 || vx > 450) setLightbox((i) => (i! - 1 + filtered.length) % filtered.length);
              }}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              draggable={false}
            />
          </AnimatePresence>
          {filtered.length > 1 && <span className="gl-lb-count">{lightbox + 1} / {filtered.length}</span>}
        </div>
      )}
    </div>
  );
}

const CSS = `
.gl-root{--green:${C.green};--gold:${C.gold};--cream:${C.cream};--bg:${C.bg};--ink:${C.ink};--muted:${C.muted};--line:${C.line};background:var(--bg);color:var(--ink);font-family:'Poppins',sans-serif;min-height:100vh}
.gl-root *{box-sizing:border-box}
.gl-eyebrow{font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:var(--gold);font-weight:600;margin:0 0 10px;text-align:center}
.gl-title{font-family:'Playfair Display',serif;font-weight:700;color:var(--green);font-size:clamp(26px,5vw,42px);line-height:1.1;margin:0;text-align:center}
.gl-title.sm{font-size:clamp(22px,3.6vw,30px)}
.gl-leaf{display:block;text-align:center;color:var(--gold);font-size:18px;margin:10px 0 0;opacity:.85}
.gl-sub{text-align:center;color:var(--muted);max-width:520px;margin:16px auto 0;line-height:1.6;font-size:14px}

.gl-nav{position:sticky;top:0;left:0;right:0;z-index:40;background:rgba(250,248,244,.92);backdrop-filter:blur(10px);box-shadow:0 1px 0 var(--line)}
.gl-nav-inner{max-width:1180px;margin:0 auto;padding:16px 22px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.gl-brand{font-family:'Playfair Display',serif;font-size:19px;font-weight:700;color:var(--green);text-decoration:none;letter-spacing:.4px}
.gl-brand span{color:var(--gold)}
.gl-nav-cta{display:inline-flex;align-items:center;gap:6px;background:var(--gold);color:#2c2408;padding:9px 16px;border-radius:999px;font-size:13px;font-weight:600;text-decoration:none}

.gl-hero{padding:clamp(40px,7vw,64px) 22px 8px}
.gl-loading{display:flex;justify-content:center;padding:80px 0;color:var(--green)}
.spin{animation:glSpin 1s linear infinite}@keyframes glSpin{to{transform:rotate(360deg)}}

.gl-section{padding:clamp(28px,5vw,48px) 22px}
.gl-section.tint{background:#fff}
.gl-container{max-width:1180px;margin:0 auto}
.gl-head{margin-bottom:20px}
.gl-empty{text-align:center;color:var(--muted);padding:30px 0}

.gl-chips{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-bottom:24px}
.gl-chip{border:1.5px solid var(--line);background:#fff;color:var(--muted);padding:9px 16px;border-radius:999px;font-size:13px;font-weight:500;cursor:pointer;transition:all .2s}
.gl-chip:hover{border-color:var(--green);color:var(--green)}
.gl-chip.on{background:var(--green);border-color:var(--green);color:#fff}
.gl-masonry{display:flex;gap:14px;align-items:flex-start}
.gl-mcol{flex:1;min-width:0;display:flex;flex-direction:column;gap:14px}
.gl-tile{position:relative;display:block;width:100%;margin:0;padding:0;border:none;border-radius:16px;overflow:hidden;cursor:pointer;background:#eee;box-shadow:0 4px 18px rgba(31,77,58,.06)}
.gl-tile img{width:100%;display:block;transition:transform .5s ease}
.gl-tile:hover img{transform:scale(1.06)}
.gl-tile-tag{position:absolute;left:10px;bottom:10px;background:rgba(31,77,58,.82);color:#fff;font-size:11px;padding:4px 10px;border-radius:999px;opacity:0;transform:translateY(6px);transition:all .25s}
.gl-tile:hover .gl-tile-tag{opacity:1;transform:translateY(0)}

.gl-pano-hint{text-align:center;color:var(--muted);font-size:13px;margin:0 0 20px}
.gl-panos{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.gl-panos.one{grid-template-columns:1fr;max-width:900px;margin:0 auto}
.gl-pano{position:relative;border-radius:20px;overflow:hidden;box-shadow:0 14px 40px rgba(31,77,58,.12);background:#0b1410}
.gl-pano-view{width:100%;height:clamp(300px,42vw,460px)}
.gl-pano-label{position:absolute;left:14px;bottom:14px;z-index:2;background:rgba(31,77,58,.86);color:#fff;font-size:13px;font-weight:600;padding:6px 14px;border-radius:999px;pointer-events:none;display:inline-flex;align-items:center;gap:6px}
.gl-pano-label::before{content:"360°";font-size:10px;background:var(--gold);color:#2c2408;padding:2px 6px;border-radius:6px;font-weight:700}
@media(max-width:760px){.gl-panos{grid-template-columns:1fr}}

.gl-cta{padding:clamp(40px,7vw,64px) 22px;text-align:center}
.gl-cta-text{font-family:'Playfair Display',serif;color:var(--green);font-size:clamp(18px,2.6vw,24px);margin:0 0 20px}
.gl-cta-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.gl-btn{display:inline-flex;align-items:center;gap:8px;height:50px;padding:0 22px;border-radius:999px;font-weight:600;font-size:14px;border:none;cursor:pointer;text-decoration:none;transition:transform .15s}
.gl-btn:hover{transform:translateY(-2px)}
.gl-btn.gold{background:var(--gold);color:#2c2408;box-shadow:0 8px 22px rgba(201,168,76,.35)}
.gl-btn.wa{background:#25D366;color:#fff}
.gl-full-link{display:inline-block;margin-top:20px;color:var(--muted);font-size:13px;text-decoration:underline}

.gl-footer{background:var(--green);color:#fff;text-align:center;padding:36px 22px 28px}
.gl-foot-brand{font-family:'Playfair Display',serif;font-size:20px;margin:0}
.gl-foot-addr{display:flex;align-items:center;justify-content:center;gap:6px;color:rgba(255,255,255,.8);font-size:12.5px;margin:10px 0 0}
.gl-foot-copy{color:rgba(255,255,255,.5);font-size:11px;margin:14px 0 0}

.gl-fab{position:fixed;bottom:22px;right:22px;width:56px;height:56px;border-radius:50%;background:#25D366;color:#fff;display:grid;place-items:center;box-shadow:0 8px 22px rgba(0,0,0,.25);z-index:45}

.gl-lb{position:fixed;inset:0;z-index:100;background:rgba(12,16,12,.9);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:24px}
.gl-lb-img{max-width:min(90vw,760px);max-height:78vh;border-radius:14px;object-fit:contain;box-shadow:0 24px 70px rgba(0,0,0,.5);cursor:grab;touch-action:none;user-select:none;-webkit-user-drag:none}
.gl-lb-img:active{cursor:grabbing}
.gl-lb-close{position:absolute;top:16px;right:16px;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.14);border:none;color:#fff;cursor:pointer;display:grid;place-items:center}
.gl-lb-count{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);color:rgba(255,255,255,.7);font-size:12px;letter-spacing:.5px}

@media(max-width:640px){
  .gl-masonry{gap:10px}
  .gl-mcol{gap:10px}
  .gl-lb-img{max-height:72vh}
}
`;
