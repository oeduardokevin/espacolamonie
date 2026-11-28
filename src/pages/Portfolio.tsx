import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin, MessageCircle, Instagram, Calendar, X, ChevronDown, ChevronLeft, ChevronRight,
  Star, Play, Heart, Navigation, Route, Loader2, Menu, Clock, Home, Sun, Users, Sparkles, Check,
} from "lucide-react";
import { isWeekendBlackFridayActive } from "@/lib/venuePricing";
import { supabase } from "@/integrations/supabase/client";
import Pano360 from "@/components/Pano360";
import {
  PORTFOLIO_CATEGORIES, portfolioUrl,
  type PortfolioMedia, type PortfolioSettings,
} from "@/lib/portfolio";

// ── Paleta (botânico-luxo) ──
const C = {
  green: "#1F4D3A", olive: "#4A5A32", oliveDeep: "#3B4A28",
  gold: "#C9A84C", cream: "#F4EFE2", bg: "#FAF8F4", ink: "#20241C",
  muted: "#6B7263", line: "#E7E1D4", white: "#FFFFFF",
};
const WHATSAPP_DEFAULT = "5531996703686";

// ── Localização (mesma da confirmação de visita) ──
const DEST_LAT = -19.7925565;
const DEST_LNG = -44.0099977;
const MAP_EMBED = "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3749.5!2d-44.01!3d-19.7926!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0xa68f59ef5f5b1d%3A0x4d97bdc51aceaa15!2sEspa%C3%A7o%20Lamoni%C3%AA!5e0!3m2!1spt-BR!2sbr!4v1";
const DEFAULT_ADDRESS_QUERY = "Espaço Lamoniê Rua Cascadura 380 Ribeirão das Neves MG";
function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371, dLat = ((lat2 - lat1) * Math.PI) / 180, dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function estimateTime(km: number) {
  const mins = Math.round(km / 0.6);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

// ── Tabela de valores (das duas artes enviadas) ──
const PRICING: Record<string, { rows: { label: string; price: string; cap: string; wedding?: boolean; was?: string }[] }> = {
  "2026": { rows: [
    { label: "Segunda a Quinta-feira", price: "380", cap: "até 40 pessoas" },
    { label: "Sexta-feira", price: "550", cap: "até 120 pessoas" },
    { label: "Sábado ou Domingo (e feriados)", price: "950", cap: "até 120 pessoas" },
    { label: "Casamento — Final de semana (Sábado ou Domingo)", price: "1.150", cap: "até 130 pessoas", wedding: true },
  ] },
  "2027": { rows: [
    { label: "Segunda a Quinta-feira", price: "380", cap: "até 40 pessoas" },
    { label: "Sexta-feira", price: "790", cap: "até 120 pessoas" },
    isWeekendBlackFridayActive()
      ? { label: "Sábado ou Domingo (e feriados) · Black Friday, reservando até 31/12", price: "950", was: "1.150", cap: "até 120 pessoas" }
      : { label: "Sábado ou Domingo (e feriados)", price: "1.150", cap: "até 120 pessoas" },
    { label: "Casamento — Final de semana (Sábado ou Domingo)", price: "1.450", cap: "até 130 pessoas", wedding: true },
  ] },
};

// ── Fallback estático (fotos já existentes em /public) ──
const FALLBACK: { url: string; category: string }[] = [
  ...["externa-1", "externa-2", "externa-3", "externa-4", "externa-5", "externa-6"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Área externa gramada" })),
  ...["interna-1", "interna-2", "interna-3", "interna-4"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Área interna/coberta" })),
  ...["noiva-1", "noiva-2", "noiva-3"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Suíte da noiva" })),
  ...["piscina-1", "piscina-2", "piscina-3"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Piscina" })),
  ...["gourmet-1", "gourmet-2"].map((n) => ({ url: `/images/galeria/${n}.jpeg`, category: "Área gourmet" })),
];
const FALLBACK_VIDEOS = ["/videos/galeria/video-1.mp4", "/videos/galeria/video-2.mp4"];

const DEFAULT_DIFERENCIAIS = [
  "Espaço amplo e reservado", "Estacionamento em frente", "Suíte da noiva completa",
  "Piscina e área gourmet", "Amplo gramado e jardim", "Atendimento próximo e humano",
];
const DEFAULT_ESTRUTURA = [
  "Salão coberto com mesas e cadeiras", "Cozinha e área gourmet equipada", "Banheiros masculino e feminino",
  "Piscina", "Área verde com gramado", "Suíte da noiva", "Estacionamento",
];
const DEFAULT_FAQS = [
  { question: "Como faço para agendar uma visita?", answer: "É só clicar em “Agendar visita”, escolher o melhor dia e horário disponíveis e confirmar." },
  { question: "Como funciona a reserva da data?", answer: "A reserva é confirmada somente após contrato e pagamento do sinal, conforme as regras do espaço." },
  { question: "Os valores mudam conforme o número de convidados?", answer: "Não. Os valores são fixos por modalidade, desde que respeitado o limite máximo de pessoas de cada pacote." },
  { question: "O espaço possui dormitórios?", answer: "Não possuímos dormitórios. O uso é por 12 horas diurnas." },
];

const NAV = [
  { id: "espacos", label: "Espaços" }, { id: "valores", label: "Valores" },
  { id: "diferenciais", label: "Diferenciais" }, { id: "instagram", label: "Instagram" },
  { id: "localizacao", label: "Localização" },
];

function waLink(phone: string, text?: string) {
  const d = (phone || "").replace(/\D/g, "");
  const full = d.length <= 11 ? `55${d}` : d;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export default function Portfolio() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<PortfolioSettings | null>(null);
  const [media, setMedia] = useState<PortfolioMedia[]>([]);
  const [mediaConfigured, setMediaConfigured] = useState(false);
  const [testimonials, setTestimonials] = useState<any[]>([]);
  const [faqs, setFaqs] = useState<any[]>([]);
  const [manualIg, setManualIg] = useState<any[]>([]);
  const [igFeed, setIgFeed] = useState<any[] | null>(null);
  const [igProfile, setIgProfile] = useState<any>(null);

  const [activeCat, setActiveCat] = useState<string>("Todos");
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [year, setYear] = useState<"2026" | "2027">("2026");
  const [navSolid, setNavSolid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cols, setCols] = useState(typeof window !== "undefined" && window.innerWidth <= 640 ? 2 : typeof window !== "undefined" && window.innerWidth <= 1024 ? 3 : 4);

  // geo
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [travelTime, setTravelTime] = useState("");
  const [geoStatus, setGeoStatus] = useState<"idle" | "loading" | "done" | "denied">("idle");

  useEffect(() => {
    const db = supabase as any;
    (async () => {
      const [s, m, t, f, ig] = await Promise.all([
        db.from("portfolio_settings").select("*").limit(1).maybeSingle(),
        db.from("portfolio_media").select("*").order("sort_order", { ascending: true }),
        db.from("portfolio_testimonials").select("*").eq("visible", true).order("sort_order", { ascending: true }),
        db.from("portfolio_faqs").select("*").eq("visible", true).order("sort_order", { ascending: true }),
        db.from("portfolio_instagram_posts").select("*").eq("visible", true).order("sort_order", { ascending: true }),
      ]);
      setSettings((s.data as any) || null);
      const allMedia = (m.data as any[]) || [];
      setMediaConfigured(allMedia.length > 0);
      setMedia(allMedia.filter((item) => item.visible));
      setTestimonials((t.data as any) || []);
      setFaqs((f.data as any) || []);
      setManualIg((ig.data as any) || []);
    })();
    // feed do instagram (Windsor)
    supabase.functions.invoke("portfolio-instagram", { body: {} }).then(({ data }) => {
      if (data?.posts?.length) setIgFeed(data.posts);
      if (data?.profile) setIgProfile(data.profile);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const onScroll = () => setNavSolid(window.scrollY > 60);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onResize = () => setCols(window.innerWidth <= 640 ? 2 : window.innerWidth <= 1024 ? 3 : 4);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const whatsapp = settings?.whatsapp || WHATSAPP_DEFAULT;
  const igUrl = settings?.instagram_url || (settings?.instagram_handle ? `https://instagram.com/${settings.instagram_handle.replace("@", "")}` : "https://instagram.com/espacolamonie");
  const diferenciais = settings?.diferenciais?.length ? settings.diferenciais : DEFAULT_DIFERENCIAIS;
  const estrutura = settings?.estrutura?.length ? settings.estrutura : DEFAULT_ESTRUTURA;
  const faqList = faqs.length ? faqs : DEFAULT_FAQS;
  const addressText = settings?.address || "Rua Cascadura, 380 — Ribeirão das Neves, MG";
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings?.address || DEFAULT_ADDRESS_QUERY)}`;
  const wazeUrl = `https://waze.com/ul?q=${encodeURIComponent(settings?.address || DEFAULT_ADDRESS_QUERY)}`;

  const panos = media.filter((m) => (m as any).is_360).map((p) => ({ url: portfolioUrl(p.file_path), title: p.title, category: p.category }));
  const dbPhotos = media.filter((m) => m.media_type === "photo" && !(m as any).is_360).map((p) => ({ url: portfolioUrl(p.file_path), category: p.category, title: p.title }));
  const dbVideos = media.filter((m) => m.media_type === "video").map((v) => portfolioUrl(v.file_path));
  const allPhotos = mediaConfigured ? dbPhotos : FALLBACK;
  const videos = mediaConfigured ? dbVideos : FALLBACK_VIDEOS;

  const cats = useMemo(() => {
    const present = PORTFOLIO_CATEGORIES.filter((c) => allPhotos.some((p) => p.category === c));
    return ["Todos", ...present];
  }, [allPhotos]);
  const filtered = activeCat === "Todos" ? allPhotos : allPhotos.filter((p) => p.category === activeCat);
  // Distribui as fotos em colunas (masonry) preenchendo da esquerda p/ direita,
  // garantindo que a ÚLTIMA foto fique na coluna da direita (não quebra o layout).
  const photoColumns = useMemo(() => {
    const columns: { p: any; i: number }[][] = Array.from({ length: cols }, () => []);
    filtered.forEach((p, i) => columns[i % cols].push({ p, i }));
    if (cols > 1 && filtered.length > cols) {
      const lastCol = (filtered.length - 1) % cols;
      if (lastCol !== 0) { const moved = columns[lastCol].pop(); if (moved) columns[0].push(moved); }
    }
    return columns;
  }, [filtered, cols]);

  const heroUrl = settings?.hero_path ? portfolioUrl(settings.hero_path) : (allPhotos[0]?.url || "/images/galeria/externa-1.jpeg");
  const igToShow = igFeed?.length ? igFeed : manualIg.map((p) => ({ id: p.id, permalink: p.url, thumb: p.thumb_url, caption: p.caption, is_reel: p.post_type === "reel", likes: 0, comments: 0 }));
  // Dados do "perfil" do Instagram (estilo print do feed)
  const igUsername = (igProfile?.username || settings?.instagram_handle || "espacolamonie").replace("@", "");
  const igAvatar = (settings as any)?.instagram_avatar_path ? portfolioUrl((settings as any).instagram_avatar_path) : "";
  const igFollowing = (settings as any)?.instagram_following as number | undefined;
  const igBio = igProfile?.biography || null;

  function calcDistance() {
    setGeoStatus("loading");
    if (!navigator.geolocation) { setGeoStatus("denied"); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { const km = haversine(pos.coords.latitude, pos.coords.longitude, DEST_LAT, DEST_LNG); setDistanceKm(Math.round(km * 10) / 10); setTravelTime(estimateTime(km)); setGeoStatus("done"); },
      () => setGeoStatus("denied"), { timeout: 10000 },
    );
  }

  // lightbox nav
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

  const scrollTo = (id: string) => { setMenuOpen(false); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  return (
    <div className="pf-root">
      <style>{CSS}</style>

      {/* ── NAV ── */}
      <header className={`pf-nav ${navSolid ? "solid" : ""}`}>
        <div className="pf-nav-inner">
          <a href="#topo" className="pf-brand" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Espaço <span>Lamoniê</span></a>
          <nav className="pf-nav-links">
            {NAV.map((n) => <button key={n.id} onClick={() => scrollTo(n.id)}>{n.label}</button>)}
          </nav>
          <a href={waLink(whatsapp, "Olá! Vim pelo site do Espaço Lamoniê.")} target="_blank" rel="noreferrer" className="pf-nav-cta"><MessageCircle size={15} /> WhatsApp</a>
          <button className="pf-burger" onClick={() => setMenuOpen((v) => !v)} aria-label="Menu"><Menu size={22} /></button>
        </div>
        {menuOpen && (
          <div className="pf-mobile-menu">
            {NAV.map((n) => <button key={n.id} onClick={() => scrollTo(n.id)}>{n.label}</button>)}
            <a href={waLink(whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        )}
      </header>

      {/* ── HERO ── */}
      <section id="topo" className="pf-hero">
        {settings?.hero_type === "video" && settings?.hero_path
          ? <video className="pf-hero-media" src={heroUrl} autoPlay muted loop playsInline />
          : <div className="pf-hero-media" style={{ backgroundImage: `url(${heroUrl})` }} />}
        <div className="pf-hero-veil" />
        <motion.div className="pf-hero-content" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.13 } } }}>
          <motion.p variants={fade} className="pf-eyebrow light">Casamentos · Aniversários · Eventos</motion.p>
          <motion.h1 variants={fade} className="pf-hero-title">{settings?.headline || "Abraçando sonhos,\ntransformando momentos"}</motion.h1>
          <motion.div variants={fade} className="pf-leaf">❦</motion.div>
          <motion.p variants={fade} className="pf-hero-sub">{settings?.subheadline || "Um espaço aconchegante, cercado de verde, para tornar o seu momento inesquecível."}</motion.p>
          <motion.div variants={fade} className="pf-hero-cta">
            <button className="pf-btn gold" onClick={() => navigate("/agendar-visita")}><Calendar size={17} /> Agendar visita</button>
            <button className="pf-btn ghost" onClick={() => scrollTo("valores")}>Ver valores</button>
            <a className="pf-btn wa" href={waLink(whatsapp, "Olá! Gostaria de informações sobre o Espaço Lamoniê.")} target="_blank" rel="noreferrer"><MessageCircle size={17} /> WhatsApp</a>
          </motion.div>
        </motion.div>
        <button className="pf-scroll" onClick={() => scrollTo("espacos")} aria-label="Descer"><ChevronDown size={26} /></button>
      </section>

      {/* ── ESPAÇOS (galeria) ── */}
      <Section id="espacos" eyebrow="Explore por categoria" title="Nossos espaços">
        <div className="pf-chips">
          {cats.map((c) => (
            <button key={c} className={`pf-chip ${activeCat === c ? "on" : ""}`} onClick={() => setActiveCat(c)}>{c}</button>
          ))}
        </div>
        {filtered.length === 0 ? <p className="pf-empty">Fotos em breve.</p> : (
          <div className="pf-masonry">
            {photoColumns.map((col, c) => (
              <div className="pf-mcol" key={c}>
                {col.map(({ p, i }) => (
                  <button key={i} className="pf-tile" onClick={() => setLightbox(i)}>
                    <img src={p.url} alt={(p as any).title || p.category} loading="lazy" />
                    <span className="pf-tile-tag">{p.category}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* ── TOUR 360° ── */}
      {panos.length > 0 && (
        <Section id="tour360" eyebrow="Olhe em volta, como se estivesse aqui" title="Tour virtual 360°" tint>
          <p className="pf-pano-hint">Arraste para girar · role para dar zoom · toque no ⛶ para tela cheia</p>
          <div className={`pf-panos ${panos.length === 1 ? "one" : ""}`}>
            {panos.map((p, i) => (
              <div className="pf-pano" key={i}>
                <div className="pf-pano-view"><Pano360 src={p.url} /></div>
                <span className="pf-pano-label">{p.title || p.category}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* ── VALORES (Agenda 2026 / 2027) ── */}
      <Section id="valores" eyebrow="Investimento no seu evento" title="Valores do nosso espaço">
        <div className="pf-year-tabs">
          {(["2026", "2027"] as const).map((y) => (
            <button key={y} className={`pf-year ${year === y ? "on" : ""}`} onClick={() => setYear(y)}><Calendar size={15} /> Agenda {y}</button>
          ))}
        </div>
        <div className="pf-price-card">
          <AnimatePresence mode="wait">
            <motion.div
              key={year}
              className="pf-price-list"
              variants={priceContainer}
              initial="hidden"
              animate="show"
              exit="exit"
            >
              {PRICING[year].rows.map((r, i) => (
                <motion.div className="pf-price-row" key={i} variants={priceRow}>
                  <div className="pf-price-label"><span className="pf-price-ic">{r.wedding ? "💍" : "🎉"}</span><span>{r.label}</span></div>
                  <div className="pf-price-val">{r.was && <s style={{ opacity: .6, fontSize: "0.8em", marginRight: 6 }}>R$ {r.was}</s>}<b>R$ {r.price}</b><small>{r.cap}</small></div>
                </motion.div>
              ))}
            </motion.div>
          </AnimatePresence>
          <div className="pf-price-notes">
            <span><Clock size={15} /> Uso por 12 horas diurnas</span>
            <span><Home size={15} /> Não possuímos dormitórios</span>
            <span><Sun size={15} /> Evento diurno</span>
          </div>
          <p className="pf-price-important"><b>Importante:</b> os valores são fixos para cada modalidade e não sofrem alteração pela quantidade de convidados, desde que respeitado o limite máximo de pessoas de cada pacote.</p>
          <div className="pf-price-actions">
            <a className="pf-btn green" href={waLink(whatsapp, `Olá! Gostaria de verificar disponibilidade e valores (Agenda ${year}).`)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Verificar disponibilidade</a>
            <button className="pf-btn outline" onClick={() => navigate("/agendar-visita")}><Calendar size={16} /> Agendar visita</button>
          </div>
        </div>
      </Section>

      {/* ── DIFERENCIAIS + ESTRUTURA ── */}
      <Section id="diferenciais" eyebrow="Por que escolher o Lamoniê" title="Diferenciais & estrutura" tint>
        <div className="pf-two">
          <div className="pf-diffs">
            {diferenciais.map((d, i) => <div className="pf-diff" key={i}><Sparkles size={17} /> <span>{d}</span></div>)}
          </div>
          <div className="pf-struct">
            <p className="pf-struct-title">Estrutura</p>
            {estrutura.map((e, i) => <div className="pf-struct-row" key={i}><Check size={15} /> <span>{e}</span></div>)}
          </div>
        </div>
      </Section>

      {/* ── DEPOIMENTOS ── */}
      {testimonials.length > 0 && (
        <Section id="depoimentos" eyebrow="O que dizem" title="Depoimentos">
          <div className="pf-tests">
            {testimonials.map((t) => (
              <div className="pf-test" key={t.id}>
                <div className="pf-stars">{Array.from({ length: t.rating || 5 }).map((_, i) => <Star key={i} size={14} fill={C.gold} color={C.gold} />)}</div>
                <p className="pf-test-text">“{t.text}”</p>
                <p className="pf-test-author">{t.author}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* ── INSTAGRAM (perfil real, só aparece quando há posts) ── */}
      {(settings?.show_instagram ?? true) && igToShow.length > 0 && (
        <Section id="instagram" eyebrow="Acompanhe nosso dia a dia" title="No Instagram" tint>
          <div className="pf-igp">
            {/* Cabeçalho do perfil (avatar + estatísticas), estilo app do Instagram */}
            <div className="pf-igp-head">
              <a href={igUrl} target="_blank" rel="noreferrer" className="pf-igp-avatar" aria-label="Abrir Instagram">
                {igAvatar ? <img src={igAvatar} alt={igUsername} /> : <span className="pf-igp-avatar-ph"><Instagram size={30} /></span>}
              </a>
              <div className="pf-igp-headinfo">
                {igProfile?.name && <p className="pf-igp-name">{igProfile.name}</p>}
                <div className="pf-igp-stats">
                  <span><b>{(igProfile?.media_count ?? igToShow.length).toLocaleString("pt-BR")}</b><i>publicações</i></span>
                  <span><b>{(igProfile?.followers ?? 0).toLocaleString("pt-BR")}</b><i>seguidores</i></span>
                  <span><b>{(igFollowing ?? 0).toLocaleString("pt-BR")}</b><i>seguindo</i></span>
                </div>
              </div>
            </div>
            {/* Bio (largura total, abaixo do cabeçalho) */}
            {igBio && <p className="pf-igp-bio">{igBio}</p>}
            <a className="pf-igp-follow" href={igUrl} target="_blank" rel="noreferrer"><Instagram size={15} /> Seguir</a>
            {/* Grade de posts */}
            <div className="pf-igp-grid">
              {igToShow.map((p: any) => (
                <a key={p.id} href={p.permalink} target="_blank" rel="noreferrer" className="pf-igp-cell" title={p.caption || "Ver no Instagram"}>
                  {p.thumb ? <img src={p.thumb} alt={p.caption || ""} loading="lazy" /> : <div className="pf-igp-cell-ph"><Instagram size={24} /></div>}
                  {p.is_reel && <Play className="pf-igp-reel" size={18} />}
                  <span className="pf-igp-cell-hover">
                    {p.likes ? <em><Heart size={16} fill="#fff" /> {p.likes.toLocaleString("pt-BR")}</em> : null}
                    {p.comments ? <em><MessageCircle size={16} fill="#fff" /> {p.comments.toLocaleString("pt-BR")}</em> : null}
                    {!p.likes && !p.comments ? <Instagram size={20} /> : null}
                  </span>
                </a>
              ))}
            </div>
          </div>
        </Section>
      )}

      {/* ── FAQ ── */}
      <Section id="faq" eyebrow="Tire suas dúvidas" title="Perguntas frequentes">
        <div className="pf-faq">
          {faqList.map((f: any, i: number) => (
            <div className={`pf-faq-item ${openFaq === i ? "open" : ""}`} key={i}>
              <button onClick={() => setOpenFaq(openFaq === i ? null : i)}><span>{f.question}</span><ChevronDown size={18} /></button>
              {openFaq === i && <p>{f.answer}</p>}
            </div>
          ))}
        </div>
      </Section>

      {/* ── LOCALIZAÇÃO ── */}
      <Section id="localizacao" eyebrow="Venha nos visitar" title="Onde estamos" tint>
        <div className="pf-loc">
          <div className="pf-map"><iframe title="Mapa Espaço Lamoniê" src={MAP_EMBED} loading="lazy" referrerPolicy="no-referrer-when-downgrade" /></div>
          <div className="pf-loc-info">
            <p className="pf-loc-addr"><MapPin size={18} /> {addressText}</p>
            <div className="pf-loc-dist">
              {geoStatus === "idle" && <button className="pf-btn outline sm" onClick={calcDistance}><Route size={16} /> Calcular distância da minha casa</button>}
              {geoStatus === "loading" && <span className="pf-loc-calc"><Loader2 size={15} className="spin" /> Calculando distância…</span>}
              {geoStatus === "denied" && <span className="pf-loc-calc muted">Não foi possível acessar sua localização. Veja a rota no mapa.</span>}
              {geoStatus === "done" && distanceKm !== null && (
                <div className="pf-loc-result"><Route size={18} /><div><b>{distanceKm} km — ~{travelTime} de carro</b><small>{distanceKm <= 5 ? "Você está pertinho! 🎉" : "Tempo estimado a partir da sua localização"}</small></div></div>
              )}
            </div>
            <div className="pf-loc-actions">
              <a className="pf-btn green sm" href={mapsUrl} target="_blank" rel="noreferrer"><Navigation size={16} /> Google Maps</a>
              <a className="pf-btn outline sm" href={wazeUrl} target="_blank" rel="noreferrer"><Navigation size={16} /> Waze</a>
            </div>
          </div>
        </div>
      </Section>

      {/* ── RODAPÉ ── */}
      <footer className="pf-footer">
        <p className="pf-foot-brand">Espaço Lamoniê</p>
        <p className="pf-foot-tag">Abraçando sonhos, transformando momentos</p>
        <div className="pf-foot-social">
          <a href={waLink(whatsapp)} target="_blank" rel="noreferrer"><MessageCircle size={20} /></a>
          <a href={igUrl} target="_blank" rel="noreferrer"><Instagram size={20} /></a>
          <a href={mapsUrl} target="_blank" rel="noreferrer"><MapPin size={20} /></a>
        </div>
        <div className="pf-foot-links">
          <a href="/agendar-visita">Agendar visita</a><a href="/politica-de-privacidade">Privacidade</a>
          <a href="/termos-de-uso">Termos</a><a href="/app">Área administrativa</a>
        </div>
        <p className="pf-foot-copy">© {new Date().getFullYear()} Espaço Lamoniê</p>
      </footer>

      {/* ── WhatsApp flutuante ── */}
      <a className="pf-fab" href={waLink(whatsapp, "Olá! Vim pelo site do Espaço Lamoniê.")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={26} /></a>

      {/* ── Lightbox (arraste para trocar de foto) ── */}
      {lightbox !== null && filtered[lightbox] && (
        <div className="pf-lb" onClick={() => setLightbox(null)}>
          <button className="pf-lb-close" onClick={() => setLightbox(null)} aria-label="Fechar"><X size={20} /></button>
          <AnimatePresence mode="wait" initial={false}>
            <motion.img
              key={lightbox}
              src={filtered[lightbox].url}
              alt=""
              className="pf-lb-img"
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
          {filtered.length > 1 && <span className="pf-lb-count">{lightbox + 1} / {filtered.length}</span>}
        </div>
      )}
    </div>
  );
}

const fade = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } } };

// Troca de agenda (2026/2027): linhas entram escalonadas com mola suave.
const priceContainer = {
  hidden: { opacity: 1 },
  show: { opacity: 1, transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
  exit: { opacity: 0, transition: { duration: 0.18, staggerChildren: 0.04, staggerDirection: -1 } },
};
const priceRow = {
  hidden: { opacity: 0, y: 24, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 420, damping: 30 } },
  exit: { opacity: 0, y: -12, transition: { duration: 0.16 } },
};

function Section({ id, eyebrow, title, children, tint }: { id: string; eyebrow: string; title: string; children: React.ReactNode; tint?: boolean }) {
  return (
    <section id={id} className={`pf-section ${tint ? "tint" : ""}`}>
      <div className="pf-container">
        <motion.div className="pf-head" initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.6 }}>
          <p className="pf-eyebrow">{eyebrow}</p>
          <h2 className="pf-title">{title}</h2>
          <span className="pf-title-leaf">❦</span>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay: 0.05 }}>
          {children}
        </motion.div>
      </div>
    </section>
  );
}

const CSS = `
.pf-root{--green:${C.green};--olive:${C.olive};--gold:${C.gold};--cream:${C.cream};--bg:${C.bg};--ink:${C.ink};--muted:${C.muted};--line:${C.line};background:var(--bg);color:var(--ink);font-family:'Poppins',sans-serif;overflow-x:hidden}
.pf-root *{box-sizing:border-box}
.pf-eyebrow{font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:var(--gold);font-weight:600;margin:0 0 10px}
.pf-eyebrow.light{color:#E9D9A6}
.pf-title{font-family:'Playfair Display',serif;font-weight:700;color:var(--green);font-size:clamp(26px,4.4vw,40px);line-height:1.08;margin:0}
.pf-title-leaf{display:block;color:var(--gold);font-size:20px;margin-top:10px;opacity:.85}
.pf-btn{display:inline-flex;align-items:center;gap:8px;height:52px;padding:0 24px;border-radius:999px;font-weight:600;font-size:15px;border:none;cursor:pointer;text-decoration:none;transition:transform .15s,box-shadow .2s,background .2s;white-space:nowrap}
.pf-btn:hover{transform:translateY(-2px)}
.pf-btn.sm{height:44px;padding:0 18px;font-size:14px}
.pf-btn.gold{background:var(--gold);color:#2c2408;box-shadow:0 8px 22px rgba(201,168,76,.35)}
.pf-btn.green{background:var(--green);color:#fff;box-shadow:0 8px 22px rgba(31,77,58,.28)}
.pf-btn.wa{background:#25D366;color:#fff}
.pf-btn.ghost{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.55)}
.pf-btn.outline{background:transparent;color:var(--green);border:1.5px solid var(--green)}
.pf-center{text-align:center;margin-top:26px}

/* NAV */
.pf-nav{position:fixed;top:0;left:0;right:0;z-index:60;transition:background .3s,box-shadow .3s,padding .3s}
.pf-nav-inner{max-width:1180px;margin:0 auto;padding:18px 22px;display:flex;align-items:center;gap:20px}
.pf-nav.solid{background:rgba(250,248,244,.92);backdrop-filter:blur(10px);box-shadow:0 1px 0 var(--line)}
.pf-brand{font-family:'Playfair Display',serif;font-size:20px;font-weight:700;color:#fff;text-decoration:none;letter-spacing:.5px}
.pf-brand span{color:var(--gold)}
.pf-nav.solid .pf-brand{color:var(--green)}
.pf-nav-links{display:flex;gap:22px;margin-left:auto}
.pf-nav-links button{background:none;border:none;color:rgba(255,255,255,.9);font-family:'Poppins';font-size:14px;font-weight:500;cursor:pointer;padding:4px 0;position:relative}
.pf-nav.solid .pf-nav-links button{color:var(--ink)}
.pf-nav-links button:hover{color:var(--gold)}
.pf-nav-cta{display:inline-flex;align-items:center;gap:6px;background:var(--gold);color:#2c2408;padding:9px 16px;border-radius:999px;font-size:13px;font-weight:600;text-decoration:none}
.pf-burger{display:none;background:none;border:none;color:#fff;margin-left:auto;cursor:pointer}
.pf-nav.solid .pf-burger{color:var(--green)}
.pf-mobile-menu{display:none;flex-direction:column;background:var(--green);padding:10px 22px 18px}
.pf-mobile-menu button,.pf-mobile-menu a{background:none;border:none;color:#fff;text-align:left;padding:12px 0;font-size:16px;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.12)}

/* HERO */
.pf-hero{position:relative;min-height:100svh;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden}
.pf-hero-media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background-size:cover;background-position:center;transform:scale(1.05);animation:pfZoom 14s ease-out forwards}
@keyframes pfZoom{to{transform:scale(1)}}
.pf-hero-veil{position:absolute;inset:0;background:linear-gradient(180deg,rgba(20,40,30,.35) 0%,rgba(20,40,30,.35) 40%,rgba(31,77,58,.82) 100%)}
.pf-hero-content{position:relative;z-index:2;padding:0 22px;max-width:780px}
.pf-hero-title{font-family:'Playfair Display',serif;color:#fff;font-weight:700;font-size:clamp(34px,7vw,64px);line-height:1.06;margin:0;white-space:pre-line;text-shadow:0 2px 30px rgba(0,0,0,.25)}
.pf-leaf{color:var(--gold);font-size:26px;margin:16px 0 6px}
.pf-hero-sub{color:rgba(255,255,255,.92);font-size:clamp(15px,2vw,18px);max-width:560px;margin:0 auto 30px;line-height:1.6}
.pf-hero-cta{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.pf-scroll{position:absolute;bottom:22px;left:50%;transform:translateX(-50%);background:none;border:none;color:#fff;cursor:pointer;z-index:2;animation:pfBounce 2s infinite}
@keyframes pfBounce{0%,100%{transform:translateX(-50%) translateY(0)}50%{transform:translateX(-50%) translateY(8px)}}

/* SECTION */
.pf-section{padding:clamp(56px,8vw,96px) 22px}
.pf-section.tint{background:#fff}
.pf-container{max-width:1180px;margin:0 auto}
.pf-head{text-align:center;margin-bottom:40px}
.pf-empty{text-align:center;color:var(--muted);padding:30px 0}

/* CHIPS + MASONRY */
.pf-chips{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-bottom:28px}
.pf-chip{border:1.5px solid var(--line);background:#fff;color:var(--muted);padding:9px 16px;border-radius:999px;font-size:13px;font-weight:500;cursor:pointer;transition:all .2s}
.pf-chip:hover{border-color:var(--green);color:var(--green)}
.pf-chip.on{background:var(--green);border-color:var(--green);color:#fff}
.pf-masonry{display:flex;gap:14px;align-items:flex-start}
.pf-mcol{flex:1;min-width:0;display:flex;flex-direction:column;gap:14px}
.pf-tile{position:relative;display:block;width:100%;margin:0;padding:0;border:none;border-radius:16px;overflow:hidden;cursor:pointer;background:#eee;box-shadow:0 4px 18px rgba(31,77,58,.06)}
.pf-tile img{width:100%;display:block;transition:transform .5s ease}
.pf-tile:hover img{transform:scale(1.06)}
.pf-tile-tag{position:absolute;left:10px;bottom:10px;background:rgba(31,77,58,.82);color:#fff;font-size:11px;padding:4px 10px;border-radius:999px;opacity:0;transform:translateY(6px);transition:all .25s}
.pf-tile:hover .pf-tile-tag{opacity:1;transform:translateY(0)}

/* VIDEOS */
.pf-videos{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.pf-video{border-radius:18px;overflow:hidden;background:#000;aspect-ratio:16/10}
.pf-video video{width:100%;height:100%;object-fit:cover}

/* TOUR 360 */
.pf-pano-hint{text-align:center;color:var(--muted);font-size:13px;margin:0 0 20px}
.pf-panos{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.pf-panos.one{grid-template-columns:1fr;max-width:900px;margin:0 auto}
.pf-pano{position:relative;border-radius:20px;overflow:hidden;box-shadow:0 14px 40px rgba(31,77,58,.12);background:#0b1410}
.pf-pano-view{width:100%;height:clamp(300px,42vw,460px)}
.pf-pano-label{position:absolute;left:14px;bottom:14px;z-index:2;background:rgba(31,77,58,.86);color:#fff;font-size:13px;font-weight:600;padding:6px 14px;border-radius:999px;pointer-events:none;display:inline-flex;align-items:center;gap:6px}
.pf-pano-label::before{content:"360°";font-size:10px;background:var(--gold);color:#2c2408;padding:2px 6px;border-radius:6px;font-weight:700}
@media(max-width:760px){.pf-panos{grid-template-columns:1fr}}

/* VALORES */
.pf-year-tabs{display:flex;gap:10px;justify-content:center;margin-bottom:26px}
.pf-year{display:inline-flex;align-items:center;gap:7px;border:1.5px solid var(--line);background:#fff;color:var(--muted);padding:11px 20px;border-radius:999px;font-weight:600;font-size:14px;cursor:pointer;transition:all .2s}
.pf-year.on{background:var(--olive);border-color:var(--olive);color:#fff;box-shadow:0 8px 20px rgba(74,90,50,.25)}
.pf-price-card{max-width:720px;margin:0 auto;background:#fff;border:1px solid var(--line);border-radius:24px;padding:clamp(18px,3vw,30px);box-shadow:0 20px 50px rgba(31,77,58,.08)}
.pf-price-list{display:flex;flex-direction:column;gap:12px}
.pf-price-row{display:flex;align-items:center;gap:14px;background:var(--cream);border-radius:16px;overflow:hidden}
.pf-price-label{display:flex;align-items:center;gap:12px;background:var(--olive);color:#fff;padding:16px 18px;flex:1;min-width:0;font-weight:600;font-size:14px;line-height:1.25;border-radius:16px 0 0 16px}
.pf-price-ic{width:30px;height:30px;flex:none;display:grid;place-items:center;font-size:20px;line-height:1}
.pf-price-val{display:flex;flex-direction:column;align-items:flex-start;padding:10px 18px 10px 4px;min-width:150px}
.pf-price-val b{font-family:'Playfair Display',serif;color:var(--green);font-size:clamp(22px,3.2vw,30px);line-height:1}
.pf-price-val small{color:var(--muted);font-size:12px;margin-top:2px}
.pf-price-notes{display:flex;flex-wrap:wrap;gap:8px 22px;justify-content:center;margin:20px 0 4px;padding:16px;background:var(--cream);border-radius:16px}
.pf-price-notes span{display:inline-flex;align-items:center;gap:8px;color:var(--green);font-size:13px;font-weight:500}
.pf-price-important{font-size:12.5px;color:var(--muted);line-height:1.55;margin:16px 4px 0;text-align:center}
.pf-price-important b{color:var(--ink)}
.pf-price-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}

/* DIFERENCIAIS */
.pf-two{display:grid;grid-template-columns:1.2fr 1fr;gap:22px}
.pf-diffs{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pf-diff{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px;font-size:14px;font-weight:500;box-shadow:0 4px 16px rgba(31,77,58,.05)}
.pf-diff svg{color:var(--gold);flex:none}
.pf-struct{background:var(--green);border-radius:20px;padding:24px;color:#fff}
.pf-struct-title{font-family:'Playfair Display',serif;font-size:19px;margin:0 0 14px;color:var(--gold)}
.pf-struct-row{display:flex;align-items:center;gap:10px;padding:8px 0;font-size:14px;border-bottom:1px solid rgba(255,255,255,.1)}
.pf-struct-row svg{color:var(--gold);flex:none}

/* DEPOIMENTOS */
.pf-tests{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
.pf-test{background:#fff;border:1px solid var(--line);border-radius:18px;padding:22px;box-shadow:0 6px 20px rgba(31,77,58,.05)}
.pf-stars{display:flex;gap:3px;margin-bottom:10px}
.pf-test-text{font-style:italic;color:var(--ink);line-height:1.6;margin:0 0 12px}
.pf-test-author{font-weight:600;color:var(--green);margin:0}

/* INSTAGRAM — perfil idêntico ao app (mobile-first) */
.pf-igp{max-width:820px;margin:0 auto;background:#fff;border:1px solid var(--line);border-radius:22px;padding:clamp(16px,4vw,28px);box-shadow:0 16px 44px rgba(31,77,58,.08);overflow:hidden}
.pf-igp-head{display:flex;align-items:center;gap:clamp(16px,5vw,34px)}
.pf-igp-avatar{width:clamp(84px,22vw,104px);height:clamp(84px,22vw,104px);border-radius:50%;flex:none;overflow:hidden;display:grid;place-items:center;padding:3px;background:linear-gradient(45deg,#f09433,#e6683c,#dc2743,#cc2366,#bc1888)}
.pf-igp-avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;border:3px solid #fff}
.pf-igp-avatar-ph{width:100%;height:100%;border-radius:50%;background:var(--green);color:#fff;display:grid;place-items:center;border:3px solid #fff}
.pf-igp-headinfo{flex:1;min-width:0}
.pf-igp-headinfo .pf-igp-name{margin:0 0 12px}
.pf-igp-stats{display:flex;justify-content:space-between;gap:6px;width:100%}
.pf-igp-stats span{display:flex;flex-direction:column;align-items:center;line-height:1.15;color:var(--muted);font-size:13px;flex:1 1 0;min-width:0;text-align:center}
.pf-igp-stats i{white-space:nowrap}
.pf-igp-stats b{color:var(--ink);font-weight:700;font-size:clamp(17px,2.2vw,20px)}
.pf-igp-stats i{font-style:normal}
.pf-igp-name{font-weight:700;color:var(--ink);margin:14px 0 3px;font-size:15px;line-height:1.25}
.pf-igp-bio{color:var(--ink);margin:14px 0 0;font-size:14px;line-height:1.5;white-space:pre-line}
.pf-igp-follow{display:flex;align-items:center;justify-content:center;gap:8px;background:#0095F6;color:#fff;font-size:14px;font-weight:600;padding:9px;border-radius:10px;text-decoration:none;margin-top:16px}
.pf-igp-follow:hover{background:#1877f2}
.pf-igp-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;margin-top:18px}
.pf-igp-cell{position:relative;aspect-ratio:1/1;overflow:hidden;display:block;background:var(--green)}
.pf-igp-cell img{width:100%;height:100%;object-fit:cover;transition:transform .4s}
.pf-igp-cell:hover img{transform:scale(1.05)}
.pf-igp-cell-ph{width:100%;height:100%;display:grid;place-items:center;color:rgba(255,255,255,.85)}
.pf-igp-reel{position:absolute;top:8px;right:8px;color:#fff;filter:drop-shadow(0 1px 3px rgba(0,0,0,.7))}
.pf-igp-cell-hover{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:18px;background:rgba(0,0,0,.42);color:#fff;opacity:0;transition:opacity .25s}
.pf-igp-cell:hover .pf-igp-cell-hover{opacity:1}
.pf-igp-cell-hover em{display:inline-flex;align-items:center;gap:6px;font-style:normal;font-weight:700;font-size:15px}
@media(max-width:640px){
  .pf-igp{padding:16px}
  .pf-igp-head{gap:14px}
  .pf-igp-avatar{width:72px;height:72px}
  .pf-igp-name{font-size:14px;margin:0 0 8px}
  .pf-igp-stats{gap:4px}
  .pf-igp-stats b{font-size:16px}
  .pf-igp-stats span{font-size:11px}
  .pf-igp-grid{gap:3px}
}
@media(max-width:380px){
  .pf-igp-avatar{width:64px;height:64px}
  .pf-igp-stats b{font-size:15px}
  .pf-igp-stats span{font-size:10px}
}

/* FAQ */
.pf-faq{max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:10px}
.pf-faq-item{background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden}
.pf-faq-item button{width:100%;display:flex;justify-content:space-between;align-items:center;gap:14px;padding:18px 20px;background:none;border:none;cursor:pointer;text-align:left;font-weight:600;color:var(--green);font-size:15px}
.pf-faq-item svg{flex:none;transition:transform .25s}
.pf-faq-item.open svg{transform:rotate(180deg)}
.pf-faq-item p{margin:0;padding:0 20px 18px;color:var(--muted);line-height:1.6;font-size:14px}

/* LOCALIZAÇÃO */
.pf-loc{display:grid;grid-template-columns:1.3fr 1fr;gap:22px;align-items:stretch}
.pf-map{border-radius:20px;overflow:hidden;min-height:320px;box-shadow:0 12px 40px rgba(31,77,58,.12)}
.pf-map iframe{width:100%;height:100%;min-height:320px;border:0;display:block}
.pf-loc-info{background:#fff;border:1px solid var(--line);border-radius:20px;padding:24px;display:flex;flex-direction:column;gap:18px}
.pf-loc-addr{display:flex;align-items:flex-start;gap:10px;color:var(--ink);font-weight:500;margin:0;line-height:1.5}
.pf-loc-addr svg{color:var(--green);flex:none;margin-top:2px}
.pf-loc-calc{display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:13px}
.pf-loc-calc.muted{color:var(--muted)}
.pf-loc-result{display:flex;align-items:center;gap:12px;background:var(--cream);border-radius:14px;padding:14px}
.pf-loc-result svg{color:var(--green);flex:none}
.pf-loc-result b{display:block;color:var(--ink);font-size:14px}
.pf-loc-result small{color:var(--muted);font-size:12px}
.pf-loc-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:auto}
.spin{animation:pfSpin 1s linear infinite}@keyframes pfSpin{to{transform:rotate(360deg)}}

/* FOOTER */
.pf-footer{background:var(--green);color:#fff;text-align:center;padding:48px 22px 34px}
.pf-foot-brand{font-family:'Playfair Display',serif;font-size:26px;margin:0}
.pf-foot-tag{color:rgba(255,255,255,.75);font-size:13px;margin:6px 0 18px;font-style:italic}
.pf-foot-social{display:flex;gap:16px;justify-content:center;margin-bottom:18px}
.pf-foot-social a{color:#fff;opacity:.9}
.pf-foot-links{display:flex;gap:16px;justify-content:center;flex-wrap:wrap;font-size:13px;margin-bottom:14px}
.pf-foot-links a{color:rgba(255,255,255,.8);text-decoration:none}
.pf-foot-copy{color:rgba(255,255,255,.5);font-size:12px;margin:0}

/* FAB */
.pf-fab{position:fixed;bottom:22px;right:22px;width:58px;height:58px;border-radius:50%;background:#25D366;color:#fff;display:grid;place-items:center;box-shadow:0 8px 22px rgba(0,0,0,.25);z-index:55;animation:pfPulse 2.4s infinite}
@keyframes pfPulse{0%{box-shadow:0 8px 22px rgba(0,0,0,.25),0 0 0 0 rgba(37,211,102,.5)}70%{box-shadow:0 8px 22px rgba(0,0,0,.25),0 0 0 16px rgba(37,211,102,0)}100%{box-shadow:0 8px 22px rgba(0,0,0,.25),0 0 0 0 rgba(37,211,102,0)}}

/* LIGHTBOX (minimalista, arrastável) */
.pf-lb{position:fixed;inset:0;z-index:100;background:rgba(12,16,12,.9);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:24px}
.pf-lb-img{max-width:min(90vw,760px);max-height:78vh;border-radius:14px;object-fit:contain;box-shadow:0 24px 70px rgba(0,0,0,.5);cursor:grab;touch-action:none;user-select:none;-webkit-user-drag:none}
.pf-lb-img:active{cursor:grabbing}
.pf-lb-close{position:absolute;top:16px;right:16px;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.14);border:none;color:#fff;cursor:pointer;display:grid;place-items:center;transition:background .2s}
.pf-lb-close:hover{background:rgba(255,255,255,.26)}
.pf-lb-count{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);color:rgba(255,255,255,.7);font-size:12px;letter-spacing:.5px}

/* RESPONSIVO */
@media(max-width:1024px){.pf-ig-grid{grid-template-columns:repeat(4,1fr)}}
@media(max-width:820px){
  .pf-nav-links,.pf-nav-cta{display:none}
  .pf-burger{display:block}
  .pf-mobile-menu{display:flex}
  .pf-two{grid-template-columns:1fr}
  .pf-loc{grid-template-columns:1fr}
}
@media(max-width:640px){
  .pf-masonry{gap:10px}
  .pf-mcol{gap:10px}
  .pf-ig-grid{grid-template-columns:repeat(3,1fr)}
  .pf-diffs{grid-template-columns:1fr}
  .pf-price-row{flex-direction:column;align-items:stretch;gap:0}
  .pf-price-label{border-radius:16px 16px 0 0}
  .pf-price-val{flex-direction:row;align-items:baseline;gap:8px;padding:12px 18px;justify-content:space-between}
  .pf-lb-img{max-height:72vh}
  .pf-btn{height:48px}
}
`;
