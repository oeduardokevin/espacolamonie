import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  CalendarDays, ChevronLeft, ChevronRight, Users, Sparkles, MapPin, X,
  Check, Clock, Home as HomeIcon, Sun, Loader2, Images, CalendarHeart,
  MessageCircle, FileSignature, ArrowRight, Info, PartyPopper, Play, Move3d, Flame,
  TrendingUp, Lock,
} from "lucide-react";
import { EVENT_TYPES, INCLUDES, PURPOSE_NOTE, VENUE, NO_DORMITORY_NOTE, EVENT_TIMES, WHATSAPP, waLink, VISIT_RULES, GAS_FEE } from "@/lib/venueInfo";
import { computeQuote, getModality, GUEST_CAP, money, isHoliday, capNote, guestTiers, isReveillonDate, isNatalDate, isBookableDate, WEEKDAY_PROMO_CAP, WEEKDAY_PROMO_PRICE, WEEKDAY_PROMO_SMALL_CAP, WEEKDAY_PROMO_SMALL_PRICE, WEEKDAY_PROMO_SMALL_END, WEEKDAY_WEDDING_PRICE, WEEKDAY_WEDDING_CAP, hasSmallPromo, isWeekendBlackFriday, WEEKEND_BF_PRICE, type Quote } from "@/lib/venuePricing";
import { track } from "@/lib/track";
import { pixel, conteudoDaData } from "@/lib/sitePixel";
import Tour360Modal, { Tour360Card, usePanos360 } from "@/components/Tour360Modal";
import { TrustBar, Tour360Invite } from "@/components/VenueProof";
import IncludesSheet, { IncludesSummary } from "@/components/IncludesSheet";
import GoogleReviews from "@/components/GoogleReviews";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3",
  cream: "#F5EFDF",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Número de atendimento — sempre de venueInfo, nunca escrito à mão aqui.
const CONTACT_WHATSAPP = WHATSAPP;

// Janela da agenda: aberta até 31/12/2027.
const WINDOW_END = "2027-12-31";
/**
 * Na promoção de segunda a sexta não há escolha de tipo de evento: vale para
 * todos (exceto resenha), sempre até 100 pessoas. Este é o tipo que vai para
 * o contrato e aparece no CRM.
 */
const PROMO_EVENT_TYPE = "Evento (promoção seg–sex)";
const isPromoDate = (dISO: string) => getModality(dISO, "") === "weekday_promo";
/** Dia com selo de Black Friday na agenda: seg–sex em promoção ou fim de semana de 2027 a R$ 950. */
const isBlackFridayDate = (dISO: string) => isPromoDate(dISO) || isWeekendBlackFriday(dISO);

/**
 * Tipo de evento no site: só duas opções, porque só casamento muda o valor.
 * O número de convidados vem preenchido com o teto da data (o preço é fixo
 * dentro do limite) — menos cliques para a pessoa chegar ao valor.
 */
const GENERAL_EVENT_TYPE = "Evento";
const WEDDING_EVENT_TYPE = "Casamento";
const capFor = (dISO: string, tipo: string) => GUEST_CAP[getModality(dISO, tipo)];

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

const fade = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 320, damping: 30 } },
  exit: { opacity: 0, y: -14, transition: { duration: 0.18 } },
};

function iso(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function todayISO() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); }
function fmtLong(dISO: string) {
  const [y, m, d] = dISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"][dt.getDay()];
  return `${wd}, ${d} de ${MONTHS[m - 1].toLowerCase()} de ${y}`;
}

async function callBooking(action: string, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/public-booking`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
    body: JSON.stringify({ action, ...extra }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Erro na requisição");
  return json;
}

/**
 * Passos do funil.
 *
 * "space" é novo e vem ANTES de "quote": mostra fotos, o que está incluso e a
 * prova social para dar valor ao espaço antes de dizer o preço. O preço agora
 * mora junto das ações (reservar / visitar), na mesma tela — o total de telas
 * não mudou, só a ordem.
 */
type Step = "agenda" | "event" | "space" | "quote" | "photos";

export default function PublicBooking() {
  const navigate = useNavigate();
  const today = todayISO();

  const [step, setStep] = useState<Step>("space");
  const isDesktop = useIsDesktop();
  // Splash só na primeira abertura do site (não repete na navegação interna).
  const [showSplash, setShowSplash] = useState(() => {
    try { return !sessionStorage.getItem("lamonie:splash-seen"); } catch { return true; }
  });
  useEffect(() => {
    if (!showSplash) return;
    try { sessionStorage.setItem("lamonie:splash-seen", "1"); } catch { /* noop */ }
    const t = setTimeout(() => setShowSplash(false), 400);
    return () => clearTimeout(t);
  }, [showSplash]);

  // Funil: registra abertura do site e cada etapa alcançada (uma vez por sessão).
  useEffect(() => { track("site_open"); }, []);
  useEffect(() => {
    if (step === "space") track("space_view");
    else if (step === "quote") {
      // Preço e escolha da ação agora acontecem na mesma tela: os dois eventos
      // marcam o mesmo momento, e o painel de Métricas continua funcionando.
      track("quote_view");
      track("choose_view");
    } else if (step === "photos") track("photos_view");
  }, [step]);

  // Cada etapa abre do topo (no desktop a página é longa e a troca ficava no meio).
  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);

  const [viewYear, setViewYear] = useState(Number(today.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [loadingBusy, setLoadingBusy] = useState(false);
  const [busyError, setBusyError] = useState(false);

  const [date, setDate] = useState<string | null>(null);
  const [eventType, setEventType] = useState("");
  const [guests, setGuests] = useState<number | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [includesOpen, setIncludesOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  // De qual tela o visitante entrou nas fotos, para o "Voltar" levar de volta ao lugar certo.
  const [photosFrom, setPhotosFrom] = useState<Step>("space");
  const { data: panos = [] } = usePanos360();

  function openTour(i = 0) { setTourIndex(i); track("tour360_open"); setTourOpen(true); }

  /** Abre a galeria guardando a tela de origem (valores ou escolha). */
  function openPhotos(from: Step) { setPhotosFrom(from); setStep("photos"); }

  /**
   * Clique na marca: volta para a agenda e sobe a página.
   * A data e o tipo de evento escolhidos são preservados de propósito — o
   * calendário reabre com a data já marcada, então ninguém perde o caminho
   * andado por ter tocado no logo.
   */
  function voltarAoInicio() {
    setTourOpen(false); setIncludesOpen(false); setMapOpen(false);
    setStep("space");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---- disponibilidade do mês visível ----
  const fetchBusy = useCallback(async (y: number, m: number) => {
    setLoadingBusy(true); setBusyError(false);
    try {
      const start = iso(y, m, 1);
      const end = iso(y, m, new Date(y, m + 1, 0).getDate());
      const data = await callBooking("get-busy-event-dates", { start_date: start, end_date: end });
      setBusy((prev) => { const s = new Set(prev); (data.busy_dates || []).forEach((d: string) => s.add(d)); return s; });
    } catch {
      // O calendário segue mostrando tudo como livre (a data é revalidada na
      // reserva), mas o contador de escassez precisa sumir: anunciar datas que
      // não conseguimos conferir seria prometer o que talvez não exista.
      setBusyError(true);
    } finally { setLoadingBusy(false); }
  }, []);

  useEffect(() => { fetchBusy(viewYear, viewMonth); }, [viewYear, viewMonth, fetchBusy]);

  /**
   * Radar de datas livres: carrega os próximos meses de uma vez.
   *
   * O Clarity mostrou centenas de toques na seta de "próximo mês": quem chega
   * do Instagram procura um fim de semana livre e vai pulando mês a mês até
   * desistir. O radar mostra direto as próximas datas livres e o quanto cada
   * mês já está tomado — sem precisar caçar no calendário.
   *
   * Em blocos de 2 meses (como o calendário, só que em paralelo), para a
   * consulta ao Google Agenda não estourar o limite de eventos por chamada.
   */
  const RADAR_MONTHS = 8;
  const [radarUntil, setRadarUntil] = useState<string | null>(null);
  const [radarError, setRadarError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const [ty, tm] = today.split("-").map(Number);
    const blocks: [string, string][] = [];
    for (let i = 0; i < RADAR_MONTHS; i += 2) {
      const sy = ty + Math.floor((tm - 1 + i) / 12), sm = (tm - 1 + i) % 12;
      const ey = ty + Math.floor((tm - 1 + i + 1) / 12), em = (tm - 1 + i + 1) % 12;
      blocks.push([iso(sy, sm, 1), iso(ey, em, new Date(ey, em + 1, 0).getDate())]);
    }
    const end = blocks[blocks.length - 1][1] > WINDOW_END ? WINDOW_END : blocks[blocks.length - 1][1];
    Promise.all(blocks.map(([start, fim]) => callBooking("get-busy-event-dates", { start_date: start, end_date: fim })))
      .then((res) => {
        if (cancelled) return;
        setBusy((prev) => { const s = new Set(prev); res.forEach((d) => (d.busy_dates || []).forEach((x: string) => s.add(x))); return s; });
        setRadarUntil(end);
      })
      .catch(() => { if (!cancelled) setRadarError(true); });
    return () => { cancelled = true; };
  }, [today]);

  // Próxima data livre e vagas por mês: usadas na abertura (espaço) e na agenda.
  const radar = useMemo(() => computeRadar(today, radarUntil, busy), [today, radarUntil, busy]);
  function irParaAgenda(origem: string) {
    track("space_cta", { origem });
    setStep("agenda");
  }

  function jumpToMonth(y: number, m: number) {
    setViewYear(y); setViewMonth(m);
    track("radar_month_click");
  }
  const calendarRef = useRef<HTMLDivElement>(null);

  const quote = useMemo(
    () => (date && eventType && guests ? computeQuote(date, eventType, guests) : null),
    [date, eventType, guests]
  );
  // O número de convidados nunca passa do teto da data (ver GuestPicker).
  const canSeeQuote = !!eventType && !!guests && !!quote && !quote.overCap;

  // Gás do fogão industrial: opcional, a pessoa inclui antes do contrato.
  const [includeGas, setIncludeGas] = useState(false);
  const gasFee = includeGas ? GAS_FEE : 0;
  const totalComGas = quote?.price != null ? quote.price + gasFee : null;
  const sinalComGas = totalComGas != null && quote ? Math.round(totalComGas * quote.depositPercent) / 100 : null;
  const restanteComGas = totalComGas != null && sinalComGas != null ? totalComGas - sinalComGas : null;

  // Etapa do evento: escolher o tipo já define os convidados (teto da data).
  function chooseEventType(t: string) {
    setEventType(t);
    if (!date) return;
    // Black Friday seg–sex, eventos em geral até 01/01/2027: a pessoa escolhe 60 (R$ 449) ou 100 (R$ 530).
    if (isPromoDate(date) && t === GENERAL_EVENT_TYPE && hasSmallPromo(date)) setGuests(null);
    else setGuests(capFor(date, t));
  }
  const continuarLabel = !eventType ? "Escolha o tipo de evento" : !guests ? "Escolha quantas pessoas" : "Continuar";
  // Meta Pixel: ViewContent = "viu o valor da sua data".
  // É o evento de otimização da campanha, por ser o de maior volume ainda
  // dentro da intenção de compra. Só dispara quando existe valor calculado.
  const viewContentEnviado = useRef(false);
  useEffect(() => {
    if (step !== "quote" || viewContentEnviado.current) return;
    if (!date || !eventType || quote?.price == null) return;
    viewContentEnviado.current = true;
    pixel("ViewContent", conteudoDaData({ eventType, date, guests, deposit: quote.deposit }));
  }, [step, date, eventType, guests, quote]);

  // Barra fixa: quem ainda não viu o preço avança para ele; quem já viu, reserva.
  // A galeria herda o destino da tela de onde a pessoa entrou nela.
  const irParaValor = step === "space" || (step === "photos" && photosFrom === "space");
  const mostrarSinal = !irParaValor;

  // Estado da janela do mês visível
  const monthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
  const afterWindow = monthKey > "2027-12";
  const is2028plus = viewYear >= 2028;

  const canPrev = monthKey > today.slice(0, 7);
  const canNext = monthKey < "2027-12"; // não navega além de dez/2027

  function shiftMonth(delta: number) {
    let m = viewMonth + delta, y = viewYear;
    if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
    setViewYear(y); setViewMonth(m);
  }

  function pickDate(dISO: string, origem: "calendario" | "radar" = "calendario") {
    // Trava a seleção enquanto as datas ocupadas do mês ainda carregam,
    // senão um clique rápido avançaria com uma data que pode estar reservada.
    if (loadingBusy && origem === "calendario") return;
    if (origem === "radar") track("radar_date_click");
    window.scrollTo({ top: 0 });
    setDate(dISO);
    // 31/12 (Réveillon) e 24/12 (Natal) já vêm com o tipo de evento definido,
    // sem passar pela grade de chips.
    if (isReveillonDate(dISO) || isNatalDate(dISO)) { setEventType("Confraternização"); setGuests(capFor(dISO, "Confraternização")); }
    // Promoção seg–sex: tipo e convidados já definidos (até 100 pessoas).
    // Até 01/01/2027 há duas faixas (R$ 449 até 60 ou R$ 530 até 100): a pessoa escolhe.
    // Black Friday seg–sex: agora também escolhe o tipo (casamento tem valor próprio).
    else if (isPromoDate(dISO)) {
      if (eventType === GENERAL_EVENT_TYPE) setGuests(hasSmallPromo(dISO) ? null : WEEKDAY_PROMO_CAP);
      else if (eventType === WEDDING_EVENT_TYPE) setGuests(WEEKDAY_PROMO_CAP);
      else { setEventType(""); setGuests(null); }
    }
    // Já escolheu o tipo antes: mantém e ajusta os convidados ao teto da nova data.
    else if (eventType === GENERAL_EVENT_TYPE || eventType === WEDDING_EVENT_TYPE) setGuests(capFor(dISO, eventType));
    // Vindo de pacote/promoção: escolhe o tipo de novo.
    else { setEventType(""); setGuests(null); }
    setStep("event");
  }

  // grade do calendário
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1).getDay();
    const days = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr: (string | null)[] = [];
    for (let i = 0; i < first; i++) arr.push(null);
    for (let d = 1; d <= days; d++) arr.push(iso(viewYear, viewMonth, d));
    return arr;
  }, [viewYear, viewMonth]);

  /**
   * Escassez real do mês visível.
   *
   * Conta só as datas de maior procura — sexta, sábado, domingo e feriado —
   * porque é nelas que a agenda realmente aperta. Somar os dias de semana
   * daria um número grande e produziria o efeito oposto ao de urgência.
   *
   * Usa as mesmas datas ocupadas já carregadas para pintar o calendário, sem
   * requisição extra.
   */
  const monthAvail = useMemo(() => {
    let total = 0, free = 0;
    for (const c of cells) {
      if (!c || c < today || c > WINDOW_END) continue;
      const [y, m, d] = c.split("-").map(Number);
      const dow = new Date(y, m - 1, d).getDay();
      if (!(dow === 0 || dow === 5 || dow === 6 || isHoliday(c))) continue;
      total++;
      if (!busy.has(c)) free++;
    }
    return { total, free };
  }, [cells, busy, today]);

  function dateState(dISO: string): "past" | "busy" | "free" {
    if (dISO < today) return "past";
    if (dISO > WINDOW_END) return "past";
    // Segunda a quinta fechadas no site (ver WEEKDAY_EVENTS_ENABLED).
    if (!isBookableDate(dISO)) return "past";
    if (busy.has(dISO)) return "busy";
    return "free";
  }

  // Largura útil por etapa: no celular tudo cabe em 448px; no computador cada
  // tela ganha a largura que o conteúdo pede (fotos largas, formulário estreito).
  const maxW = !isDesktop ? 448
    : step === "space" ? 1160
    : step === "agenda" ? 1000
    : step === "quote" ? 960
    : step === "photos" ? 1080
    : 640;

  // Barra fixa do pé: no celular, sempre; no computador só na galeria — nas
  // outras telas o botão principal já está à vista na coluna lateral.
  const barraNoEspaco = step === "space" || (step === "photos" && photosFrom === "space");
  const barraNoValor = (step === "quote" || (step === "photos" && photosFrom === "quote")) && !!quote;
  const mostrarBarra = (barraNoEspaco || barraNoValor) && (!isDesktop || step === "photos")
    && !tourOpen && !includesOpen && !mapOpen;

  // O mês visível tem dia livre da Black Friday? (aviso e legenda da agenda)
  const mesTemBlackFriday = cells.some((c) => !!c && dateState(c) === "free" && isPromoDate(c));
  const mesTemPromo449 = cells.some((c) => !!c && dateState(c) === "free" && isPromoDate(c) && hasSmallPromo(c));
  const mesTemBFFimDeSemana = cells.some((c) => !!c && dateState(c) === "free" && isWeekendBlackFriday(c));

  const calendarCard = (
    <div ref={calendarRef} style={{ ...card, padding: isDesktop ? 24 : 18, scrollMarginTop: 84 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <button onClick={() => canPrev && shiftMonth(-1)} disabled={!canPrev} style={navBtn(canPrev)} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
        <span style={{ fontFamily: serif, fontSize: isDesktop ? 21 : 18, fontWeight: 700, color: PL.green }}>{MONTHS[viewMonth]} {viewYear}</span>
        <button onClick={() => canNext && shiftMonth(1)} disabled={!canNext} style={navBtn(canNext)} aria-label="Próximo mês"><ChevronRight size={18} /></button>
      </div>

      {is2028plus ? (
        <WindowNotice is2028={is2028plus} />
      ) : (
        <>
          {/* Mês sem fim de semana livre: uma linha com atalho para o
              próximo mês que ainda tem — sem beco sem saída. */}
          {!loadingBusy && !busyError && monthAvail.total > 0 && monthAvail.free === 0 && (() => {
            const prox = proximoMesComVaga(busy, today, viewYear, viewMonth, radarUntil);
            return (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, padding: "9px 12px", borderRadius: 12, background: "#FBF1F2", border: "1px solid #E9C9CE" }}>
                <span style={{ width: 6, height: 6, borderRadius: 9, background: "#B0424F", flexShrink: 0 }} />
                <p style={{ flex: 1, fontSize: 12.5, color: "#8E2F3D", lineHeight: 1.35 }}>
                  Fins de semana de {MONTHS[viewMonth].toLowerCase()} esgotados
                </p>
                {prox && (
                  <button onClick={() => jumpToMonth(prox.y, prox.m)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: sans, fontSize: 12.5, fontWeight: 700, color: PL.green, whiteSpace: "nowrap", textDecoration: "underline", textUnderlineOffset: 3 }}>
                    Ver {MONTHS[prox.m].toLowerCase()} →
                  </button>
                )}
              </div>
            );
          })()}
          {mesTemBFFimDeSemana && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, padding: "9px 12px", borderRadius: 12, background: "linear-gradient(135deg, #10261B 0%, #1F4D3A 100%)", border: `1.5px solid ${PL.gold}` }}>
              <span style={{ flexShrink: 0, background: "linear-gradient(180deg, #F6D97A, #C9A84C)", color: "#10261B", fontWeight: 900, fontSize: 10.5, letterSpacing: ".04em", borderRadius: 7, padding: "4px 7px", lineHeight: 1.05, textAlign: "center" }}>BLACK<br />FRIDAY</span>
              <p style={{ flex: 1, fontSize: 12.5, color: "#fff", lineHeight: 1.35, fontWeight: 600 }}>
                Sábado, domingo e feriado por <b style={{ color: "#F6D97A" }}>{money(WEEKEND_BF_PRICE)}</b> <span style={{ textDecoration: "line-through", opacity: .7 }}>{money(1150)}</span>. Reservando até 31/12. Exceto casamento.
              </p>
            </div>
          )}
          {mesTemBlackFriday && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, padding: "9px 12px", borderRadius: 12, background: "linear-gradient(135deg, #10261B 0%, #1F4D3A 100%)", border: `1.5px solid ${PL.gold}` }}>
              <span style={{ flexShrink: 0, background: "linear-gradient(180deg, #F6D97A, #C9A84C)", color: "#10261B", fontWeight: 900, fontSize: 10.5, letterSpacing: ".04em", borderRadius: 7, padding: "4px 7px", lineHeight: 1.05, textAlign: "center" }}>BLACK<br />FRIDAY</span>
              <p style={{ flex: 1, fontSize: 12.5, color: "#fff", lineHeight: 1.35, fontWeight: 600 }}>
                Segunda a sexta {mesTemPromo449 ? <>a partir de <b style={{ color: "#F6D97A" }}>{money(WEEKDAY_PROMO_SMALL_PRICE)}</b></> : <>por <b style={{ color: "#F6D97A" }}>{money(WEEKDAY_PROMO_PRICE)}</b></>}. Toque num dia <b style={{ color: "#F6D97A" }}>dourado</b>.
              </p>
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: isDesktop ? 6 : 4, marginBottom: 6 }}>
            {WEEKDAYS.map((w, i) => <div key={i} style={{ textAlign: "center", fontSize: 11, fontWeight: 700, color: PL.textLight }}>{w}</div>)}
          </div>
          <div style={{ position: "relative" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: isDesktop ? 6 : 4, opacity: loadingBusy ? 0.45 : 1, transition: "opacity .2s", pointerEvents: loadingBusy ? "none" : "auto" }}>
              {cells.map((c, i) => {
                if (!c) return <div key={i} />;
                const st = dateState(c);
                const day = Number(c.slice(8, 10));
                const holiday = isHoliday(c);
                const disabled = st !== "free" || loadingBusy;
                return (
                  <button key={i} onClick={() => !disabled && pickDate(c)} disabled={disabled}
                    title={st === "busy" ? "Data indisponível" : holiday ? "Feriado" : ""}
                    className={st === "free" ? "lam-dia-livre" : undefined}
                    style={{ ...dayCell(st, holiday, st === "free" && isBlackFridayDate(c)), ...(isDesktop ? { aspectRatio: "1.25", fontSize: 15 } : null) }}>
                    {day}
                    {st === "busy" && <span style={{ position: "absolute", bottom: 4, left: "50%", transform: "translateX(-50%)", width: 4, height: 4, borderRadius: 9, background: "#D1495B" }} />}
                    {holiday && st === "free" && <span style={{ position: "absolute", top: 3, right: 4, width: 5, height: 5, borderRadius: 9, background: PL.gold }} />}
                    {st === "free" && isBlackFridayDate(c) && <span style={{ position: "absolute", bottom: 2, left: 0, right: 0, textAlign: "center", fontSize: isDesktop ? 9 : 7.5, fontWeight: 900, letterSpacing: ".04em", color: "#7A5A0E" }}>BF</span>}
                  </button>
                );
              })}
            </div>
            {loadingBusy && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <Loader2 className="animate-spin" size={26} color={PL.green} />
              </div>
            )}
          </div>
          <Legend blackFriday={mesTemBlackFriday || mesTemBFFimDeSemana} />
        </>
      )}
    </div>
  );

  return (
    <div style={{ minHeight: "100dvh", background: PL.bg, fontFamily: sans, color: PL.text, overflowX: "clip" }}>
      <style>{`
        .lam-dia-livre { transition: background .15s, transform .15s; }
        @media (hover: hover) { .lam-dia-livre:hover { background: ${PL.green}22 !important; transform: translateY(-1px); } }
        .lam-foto { transition: transform .5s cubic-bezier(.2,.8,.2,1); }
        @media (hover: hover) { .lam-foto-wrap:hover .lam-foto { transform: scale(1.04); } }
        @media (prefers-reduced-motion: reduce) { .lam-foto, .lam-dia-livre { transition: none; } }
      `}</style>
      <TopBar onHome={voltarAoInicio} wide={isDesktop} />

      <div style={{ maxWidth: maxW, margin: "0 auto", padding: isDesktop ? "22px 32px 80px" : "18px 16px 60px", transition: "max-width .25s" }}>
        <Stepper step={step} />

        <AnimatePresence mode="wait">
          {/* ------------------------- 1. O ESPAÇO (abertura: fotos, incluso, local) */}
          {step === "space" && (
            <motion.section key="space" {...fade}>
              {isDesktop ? (
                <>
                  <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 24, marginBottom: 18 }}>
                    <div>
                      <p style={eyebrow}>Espaço para eventos · Ribeirão das Neves</p>
                      <h1 style={{ fontFamily: serif, fontSize: 40, fontWeight: 800, color: PL.green, lineHeight: 1.08, marginTop: 6, textWrap: "balance" as any }}>
                        Piscina, área verde e 12 horas só para o seu evento
                      </h1>
                    </div>
                    <button onClick={() => openPhotos("space")} style={{ ...ghostBtn, display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                      <Images size={17} /> Ver as {GALLERY_COUNT} fotos e vídeos
                    </button>
                  </div>

                  <PhotoMosaic onOpenAll={() => openPhotos("space")} />

                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", gap: 36, marginTop: 30, alignItems: "start" }}>
                    <div style={{ display: "grid", gap: 18 }}>
                      <TrustBar />
                      {panos.length > 0 && <Tour360Invite onOpen={() => openTour(0)} />}
                      <IncludesSummary onOpen={() => { track("includes_open"); setIncludesOpen(true); }} />
                      <GoogleReviews />
                      <LocationCard wide />
                    </div>
                    <div style={{ position: "sticky", top: 96 }}>
                      <BookingCard proxima={radar?.proxima ?? null} meses={radar?.meses ?? []} today={today}
                        onAgenda={() => irParaAgenda("lateral")}
                        onPick={(d) => { track("space_cta", { origem: "proxima_data" }); pickDate(d, "radar"); }} />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Celular: a mesma tela "Conheça o espaço" de antes, só que agora abre o site. */}
                  <Heading title="Conheça o espaço" subtitle="Fotos, o que está incluso e onde ficamos." />

                  {/* As fotos vêm primeiro: é o que responde "vale a pena?" antes do número. */}
                  <PhotoStrip onOpenAll={() => openPhotos("space")} />

                  <div style={{ marginTop: 14 }}><TrustBar /></div>

                  {panos.length > 0 && (
                    <div style={{ marginTop: 12 }}><Tour360Invite onOpen={() => openTour(0)} /></div>
                  )}

                  <div style={{ marginTop: 14 }}>
                    <IncludesSummary onOpen={() => { track("includes_open"); setIncludesOpen(true); }} />
                  </div>

                  <div style={{ marginTop: 16 }}><GoogleReviews /></div>

                  <button onClick={() => setMapOpen(true)} style={{ ...card, marginTop: 14, width: "100%", display: "flex", alignItems: "center", gap: 12, cursor: "pointer", textAlign: "left" }}>
                    <div style={{ width: 42, height: 42, borderRadius: 12, background: `${PL.green}12`, display: "grid", placeItems: "center", flexShrink: 0 }}><MapPin size={20} color={PL.green} /></div>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: PL.green }}>Onde ficamos</p>
                      <p style={{ fontSize: 12.5, color: PL.textMuted }}>Toque para ver o local no mapa</p>
                    </div>
                    <ChevronRight size={18} color={PL.textLight} />
                  </button>

                  {/* Espaço para a barra fixa não cobrir o último cartão. */}
                  <div style={{ height: 76 }} />
                </>
              )}
            </motion.section>
          )}

          {/* ---------------------------------------------- 2. AGENDA */}
          {step === "agenda" && (
            <motion.section key="agenda" {...fade}>
              {isDesktop ? (
                <div style={{ display: "grid", gridTemplateColumns: "340px minmax(0, 1fr)", gap: 32, alignItems: "start" }}>
                  <div style={{ position: "sticky", top: 96 }}>
                    <p style={eyebrow}>Passo 2 de 4</p>
                    <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 800, color: PL.green, lineHeight: 1.12, margin: "6px 0 8px" }}>Escolha a data do seu evento</h1>
                    <p style={{ fontSize: 14, color: PL.textMuted, lineHeight: 1.55, marginBottom: 18 }}>Clique numa data livre para ver o valor na hora.</p>
                    {!radarError && (
                      <AgendaRadar today={today} until={radarUntil} busy={busy} viewYear={viewYear} viewMonth={viewMonth}
                        onPick={(d) => pickDate(d, "radar")} onMonth={jumpToMonth} wrap />
                    )}
                    <p style={{ fontSize: 12.5, color: PL.textMuted, marginTop: 14, lineHeight: 1.5 }}>
                      Nossa agenda está aberta até <b>dezembro de 2027</b>.
                    </p>
                    <button onClick={() => setStep("space")} style={linkBtn}><ChevronLeft size={15} /> Voltar para o espaço</button>
                  </div>
                  {calendarCard}
                </div>
              ) : (
                <>
                  <Heading title="Escolha a data do seu evento" subtitle="Toque numa data livre para ver o valor na hora." />
                  {!radarError && (
                    <AgendaRadar today={today} until={radarUntil} busy={busy} viewYear={viewYear} viewMonth={viewMonth}
                      onPick={(d) => pickDate(d, "radar")} onMonth={jumpToMonth} />
                  )}
                  {calendarCard}
                  <p style={{ fontSize: 12.5, color: PL.textMuted, textAlign: "center", marginTop: 14, lineHeight: 1.5 }}>
                    Nossa agenda está aberta até <b>dezembro de 2027</b>.
                  </p>
                </>
              )}
            </motion.section>
          )}

          {/* ---------------------------------------------- 3. EVENTO */}
          {step === "event" && date && (
            <motion.section key="event" {...fade}>
              <Heading title="Sobre o seu evento" subtitle={fmtLong(date)} big={isDesktop} />
              <div style={{ ...card, padding: isDesktop ? 24 : 18 }}>
                {isReveillonDate(date) || isNatalDate(date) ? (
                  <div style={{
                    display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 18,
                    padding: "12px 14px", borderRadius: 12, background: `${PL.gold}14`, border: `1px solid ${PL.gold}44`,
                  }}>
                    <PartyPopper size={20} color={PL.gold} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <p style={{ fontSize: 14, fontWeight: 700, color: PL.green }}>
                        {isReveillonDate(date) ? "Pacote de Réveillon" : "Pacote de Natal"}
                      </p>
                      <p style={{ fontSize: 12.5, color: PL.textMuted, marginTop: 2, lineHeight: 1.5 }}>
                        {isReveillonDate(date)
                          ? "31 de dezembro e 1º de janeiro juntos, em uma única reserva"
                          : "24 e 25 de dezembro juntos, em uma única reserva"} · até 120 pessoas · {money(2500)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {isWeekendBlackFriday(date) && (
                      <div style={{
                        display: "flex", alignItems: "center", gap: 12, marginBottom: 16,
                        padding: "12px 14px", borderRadius: 14, background: "linear-gradient(135deg, #10261B 0%, #1F4D3A 100%)",
                        border: `1.5px solid ${PL.gold}`, color: "#fff",
                      }}>
                        <span style={{ flexShrink: 0, background: `linear-gradient(180deg, #F6D97A, ${PL.gold})`, color: "#10261B", fontWeight: 900, fontSize: 12, letterSpacing: ".04em", borderRadius: 8, padding: "6px 8px", lineHeight: 1.05, textAlign: "center" }}>
                          BLACK<br />FRIDAY
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 14.5, fontWeight: 800 }}>
                            Fim de semana de 2027 por <span style={{ color: "#F6D97A" }}>{money(WEEKEND_BF_PRICE)}</span> <span style={{ fontSize: 12.5, fontWeight: 600, textDecoration: "line-through", opacity: .7 }}>{money(1150)}</span>
                          </p>
                          <p style={{ fontSize: 12, color: "#CFE3D7", marginTop: 3, lineHeight: 1.45 }}>
                            Para eventos em geral, reservando até 31 de dezembro. Casamento segue no valor normal.
                          </p>
                        </div>
                      </div>
                    )}
                    {isPromoDate(date) && (
                      <div style={{
                        display: "flex", alignItems: "center", gap: 12, marginBottom: 16,
                        padding: "12px 14px", borderRadius: 14, background: "linear-gradient(135deg, #10261B 0%, #1F4D3A 100%)",
                        border: `1.5px solid ${PL.gold}`, color: "#fff",
                      }}>
                        <span style={{ flexShrink: 0, background: `linear-gradient(180deg, #F6D97A, ${PL.gold})`, color: "#10261B", fontWeight: 900, fontSize: 12, letterSpacing: ".04em", borderRadius: 8, padding: "6px 8px", lineHeight: 1.05, textAlign: "center" }}>
                          BLACK<br />FRIDAY
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 14.5, fontWeight: 800 }}>
                            Segunda a sexta {hasSmallPromo(date) ? <>a partir de <span style={{ color: "#F6D97A" }}>{money(WEEKDAY_PROMO_SMALL_PRICE)}</span></> : <>por <span style={{ color: "#F6D97A" }}>{money(WEEKDAY_PROMO_PRICE)}</span></>}
                          </p>
                          <p style={{ fontSize: 12, color: "#CFE3D7", marginTop: 3, lineHeight: 1.45 }}>
                            Eventos em geral{hasSmallPromo(date) ? " até 1º de janeiro de 2027" : ""}, exceto resenha. Casamento: {money(WEEKDAY_WEDDING_PRICE)} até {WEEKDAY_WEDDING_CAP} pessoas.
                          </p>
                        </div>
                      </div>
                    )}
                    <label style={fieldLbl}>Tipo de evento</label>
                    <div style={{ display: "grid", gap: 10 }}>
                      {[
                        { tipo: GENERAL_EVENT_TYPE, titulo: "Eventos em geral", desc: "Aniversários, chás, confraternizações e outras festas" },
                        { tipo: WEDDING_EVENT_TYPE, titulo: "Casamento ou recepção de casamento", desc: "Cerimônia e/ou festa de casamento" },
                      ].map(({ tipo, titulo, desc }) => {
                        const ativo = eventType === tipo;
                        return (
                          <motion.button
                            key={tipo} whileTap={{ scale: 0.98 }} onClick={() => chooseEventType(tipo)}
                            role="radio" aria-checked={ativo}
                            style={{
                              display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left",
                              padding: isDesktop ? "18px 18px" : "14px 14px", borderRadius: 14, cursor: "pointer", fontFamily: sans,
                              border: `1.5px solid ${ativo ? PL.green : PL.border}`,
                              background: ativo ? `${PL.green}0D` : PL.white,
                            }}
                          >
                            <span style={{ width: 20, height: 20, borderRadius: 99, flexShrink: 0, display: "grid", placeItems: "center", border: `2px solid ${ativo ? PL.green : "#CBD5C6"}` }}>
                              {ativo && <span style={{ width: 10, height: 10, borderRadius: 99, background: PL.green }} />}
                            </span>
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color: PL.text }}>{titulo}</span>
                              <span style={{ display: "block", fontSize: 12, color: PL.textMuted, marginTop: 2 }}>{desc}</span>
                            </span>
                            {isPromoDate(date) ? (
                              <span style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: PL.textMuted }}>
                                  {tipo === WEDDING_EVENT_TYPE ? `até ${WEEKDAY_WEDDING_CAP} pessoas` : hasSmallPromo(date) ? "a partir de" : `até ${WEEKDAY_PROMO_CAP} pessoas`}
                                </span>
                                <span style={{ display: "block", fontFamily: serif, fontSize: 17, fontWeight: 800, color: PL.green }}>
                                  {money(tipo === WEDDING_EVENT_TYPE ? WEEKDAY_WEDDING_PRICE : hasSmallPromo(date) ? WEEKDAY_PROMO_SMALL_PRICE : WEEKDAY_PROMO_PRICE)}
                                </span>
                              </span>
                            ) : (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, color: ativo ? PL.green : PL.textMuted, whiteSpace: "nowrap" }}>
                                <Users size={14} /> até {capFor(date, tipo)}
                              </span>
                            )}
                          </motion.button>
                        );
                      })}
                    </div>
                    {isPromoDate(date) && eventType === GENERAL_EVENT_TYPE && hasSmallPromo(date) && (
                      <>
                        <label style={{ ...fieldLbl, marginTop: 16 }}>Quantas pessoas?</label>
                        <div style={{ display: "grid", gap: 10 }}>
                          {[
                            { cap: WEEKDAY_PROMO_SMALL_CAP, preco: WEEKDAY_PROMO_SMALL_PRICE, desc: "Ideal para aniversários e reuniões menores" },
                            { cap: WEEKDAY_PROMO_CAP, preco: WEEKDAY_PROMO_PRICE, desc: "Para festas maiores" },
                          ].map(({ cap, preco, desc }) => {
                            const ativo = guests === cap;
                            return (
                              <motion.button
                                key={cap} whileTap={{ scale: 0.98 }} onClick={() => setGuests(cap)}
                                role="radio" aria-checked={ativo}
                                style={{
                                  display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left",
                                  padding: isDesktop ? "18px 18px" : "14px 14px", borderRadius: 14, cursor: "pointer", fontFamily: sans,
                                  border: `1.5px solid ${ativo ? PL.green : PL.border}`,
                                  background: ativo ? `${PL.green}0D` : PL.white,
                                }}
                              >
                                <span style={{ width: 20, height: 20, borderRadius: 99, flexShrink: 0, display: "grid", placeItems: "center", border: `2px solid ${ativo ? PL.green : "#CBD5C6"}` }}>
                                  {ativo && <span style={{ width: 10, height: 10, borderRadius: 99, background: PL.green }} />}
                                </span>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                  <span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color: PL.text }}>Até {cap} pessoas</span>
                                  <span style={{ display: "block", fontSize: 12, color: PL.textMuted, marginTop: 2 }}>{desc}</span>
                                </span>
                                <span style={{ fontFamily: serif, fontSize: 17, fontWeight: 800, color: PL.green, whiteSpace: "nowrap" }}>{money(preco)}</span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Botões presos ao pé da tela: o "Continuar" nunca some abaixo da dobra. */}
              <div style={{
                position: isDesktop ? "static" : "sticky", bottom: 0, zIndex: 5, display: "flex", gap: 10,
                margin: isDesktop ? "18px 0 0" : "16px -16px 0", padding: isDesktop ? 0 : "12px 16px calc(12px + env(safe-area-inset-bottom))",
                background: isDesktop ? "none" : `linear-gradient(180deg, ${PL.bg}00 0%, ${PL.bg} 28%)`,
              }}>
                <button onClick={() => setStep("agenda")} style={ghostBtn}>Voltar</button>
                <button disabled={!canSeeQuote} onClick={() => setStep("quote")} style={primaryBtn(canSeeQuote)}>
                  {continuarLabel} {canSeeQuote && <ArrowRight size={17} />}
                </button>
              </div>
            </motion.section>
          )}

          {/* --------------------------- 4. O VALOR + AS AÇÕES (mesma tela) */}
          {step === "quote" && quote && date && (
            <motion.section key="quote" {...fade}>
              <Heading title="O valor da sua data" subtitle={`${eventType} · ${fmtLong(date)}`} big={isDesktop} />

              <div style={isDesktop ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 28, alignItems: "start" } : undefined}>
                <div>
                  <div style={{ ...card, background: `linear-gradient(135deg, ${PL.green} 0%, #17402F 100%)`, color: "#fff", textAlign: "center", padding: isDesktop ? 28 : 18 }}>
                    <p style={{ fontSize: 13, color: "#CFE3D7", fontWeight: 600 }}>{quote.modalityLabel} · {quote.tierLabel}</p>
                    {quote.regularPrice != null && (
                      <p style={{ fontSize: 13.5, color: "#CFE3D7", marginTop: 8 }}>
                        de <span style={{ textDecoration: "line-through" }}>{money(quote.regularPrice + (totalComGas! - quote.price!))}</span> por
                      </p>
                    )}
                    <p style={{ fontFamily: serif, fontSize: isDesktop ? 54 : 46, fontWeight: 800, margin: "6px 0 2px", letterSpacing: "-0.02em" }}>{money(totalComGas!)}</p>
                    {includeGas && (
                      <p style={{ fontSize: 12, color: "#CFE3D7" }}>{money(quote.price!)} + {money(GAS_FEE)} do gás</p>
                    )}
                    <div style={{ display: "inline-flex", gap: 18, marginTop: 10, padding: "10px 18px", background: "rgba(255,255,255,.1)", borderRadius: 14 }}>
                      <div><p style={{ fontSize: 11, color: "#CFE3D7" }}>{quote.depositPercent >= 100 ? "Sinal (valor total)" : `Sinal (${quote.depositPercent}%)`}</p><p style={{ fontSize: 17, fontWeight: 700, color: PL.gold }}>{money(sinalComGas!)}</p></div>
                      {quote.depositPercent < 100 && (
                        <>
                          <div style={{ width: 1, background: "rgba(255,255,255,.18)" }} />
                          <div><p style={{ fontSize: 11, color: "#CFE3D7" }}>Restante</p><p style={{ fontSize: 17, fontWeight: 700 }}>{money(restanteComGas!)}</p></div>
                        </>
                      )}
                    </div>
                    <p style={{ fontSize: 11.5, color: "#B7CFC0", marginTop: 12 }}>
                      {quote.depositPercent >= 100
                        ? `Nesta faixa o day use é pago integralmente na reserva. Limite de ${quote.cap} pessoas.`
                        : `Valor fixo da modalidade, respeitado o limite de ${quote.cap} pessoas.`}
                    </p>
                  </div>

                  {/* O que já está no valor + o gás, que a pessoa decide incluir agora. */}
                  <div style={{ marginTop: 12 }}>
                    <GasOption on={includeGas} onToggle={() => { const on = !includeGas; setIncludeGas(on); track("gas_toggle", { on }); }} />
                  </div>
                </div>

                <div>
                  <p style={{ fontSize: isDesktop ? 15 : 12.5, color: isDesktop ? PL.green : PL.textMuted, margin: isDesktop ? "4px 2px 12px" : "20px 2px 10px", fontWeight: 700, fontFamily: isDesktop ? serif : sans }}>
                    Como podemos te ajudar?
                  </p>
                  <div style={{ display: "grid", gap: 12 }}>
                    <ActionCard icon={<CalendarHeart size={22} />} title="Reservar esta data" desc="Nada é cobrado agora: a data fica segurada por 24h enquanto você assina o contrato." highlight onClick={goReserve} />
                    {/* Na promoção de segunda a sexta o caminho é só reservar. */}
                    {quote.modality !== "weekday_promo" && (
                      <ActionCard icon={<CalendarDays size={22} />} title="Agendar uma visita" desc={`Conheça o espaço pessoalmente antes de decidir — ${VISIT_RULES.weekdayLabelPlural}, ${VISIT_RULES.hoursLabel}.`} onClick={goVisit} />
                    )}
                  </div>
                  {isDesktop && <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 14 }}>
                    <button onClick={() => setStep("event")} style={linkBtn}><ChevronLeft size={15} /> Mudar o tipo de evento</button>
                    <button onClick={() => setStep("agenda")} style={linkBtn}><CalendarDays size={15} /> Trocar a data</button>
                    <button onClick={() => openPhotos("quote")} style={linkBtn}><Images size={15} /> Rever as fotos</button>
                  </div>}
                </div>
              </div>

              {/* Espaço para a barra fixa não cobrir o último cartão. */}
              {!isDesktop && <div style={{ height: 76 }} />}
            </motion.section>
          )}

          {/* ---------------------------------------------- FOTOS */}
          {step === "photos" && (
            <motion.section key="photos" {...fade}>
              <Heading title="Nosso espaço" subtitle="Um pouco do que preparamos para o seu dia." big={isDesktop} />
              <PhotoGallery panos={panos} onOpenTour={openTour} cols={isDesktop ? 4 : 2} />
              <div style={{ height: 76 }} />
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* Barra fixa: garante que a ação principal esteja sempre a um toque. */}
      <AnimatePresence>
        {mostrarBarra && (
          <motion.div
            key="acao-fixa"
            initial={{ y: 90 }} animate={{ y: 0 }} exit={{ y: 90 }}
            transition={{ type: "spring", stiffness: 340, damping: 32 }}
            style={{
              position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 60,
              background: `${PL.white}F2`, backdropFilter: "blur(12px)",
              borderTop: `1px solid ${PL.border}`,
              padding: "12px 16px calc(12px + env(safe-area-inset-bottom))",
            }}
          >
            <div style={{ maxWidth: isDesktop ? 720 : 448, margin: "0 auto", display: "flex", alignItems: "center", gap: 10 }}>
              {step !== "space" && (
                <button
                  onClick={() => setStep(step === "photos" ? photosFrom : "event")}
                  aria-label={step === "photos" ? (photosFrom === "quote" ? "Voltar para o valor" : "Voltar para o espaço") : "Voltar e mudar o tipo de evento"}
                  style={{ width: 46, height: 52, borderRadius: 14, flexShrink: 0, border: `1.5px solid ${PL.border}`, background: "#fff", color: PL.text, cursor: "pointer", display: "grid", placeItems: "center" }}
                >
                  <ChevronLeft size={19} />
                </button>
              )}

              {barraNoValor && (
                <div style={{ minWidth: 0, flexShrink: 0 }}>
                  <p style={{ fontSize: 10, color: PL.textLight, letterSpacing: ".04em", textTransform: "uppercase", lineHeight: 1.2 }}>Sinal</p>
                  <p style={{ fontFamily: serif, fontSize: 19, fontWeight: 800, color: PL.green, lineHeight: 1.15 }}>{money(sinalComGas!)}</p>
                </div>
              )}

              {barraNoEspaco ? (
                <button onClick={() => irParaAgenda("barra")} style={{ ...primaryBtn(true), flex: 1, height: 52 }}>
                  Ver o valor da minha data <ArrowRight size={17} />
                </button>
              ) : (
                <button onClick={goReserve} style={{ ...primaryBtn(true), flex: 1, height: 52 }}>
                  Reservar esta data <ArrowRight size={17} />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{includesOpen && <IncludesSheet onClose={() => setIncludesOpen(false)} />}</AnimatePresence>
      <AnimatePresence>{mapOpen && <MapModal onClose={() => setMapOpen(false)} />}</AnimatePresence>
      <AnimatePresence>
        {tourOpen && (
          <Tour360Modal
            panos={panos}
            index={tourIndex}
            onIndex={setTourIndex}
            onClose={() => setTourOpen(false)}
            onReserve={canSeeQuote ? () => { setTourOpen(false); goReserve(); } : undefined}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{showSplash && <Splash key="splash" />}</AnimatePresence>
    </div>
  );

  // ---- ações ----
  function goVisit() {
    track("visit_click");
    try {
      sessionStorage.setItem("lamonie:event-prefill", JSON.stringify({ eventType, guestCount: guests, interestDate: date }));
    } catch { /* noop */ }
    navigate("/agendar-visita");
  }
  function goReserve() {
    track("reserve_click");
    // Meta Pixel: InitiateCheckout = começou a reserva (saiu do valor para o
    // formulário). O eventId vai junto no sessionStorage para que a reserva
    // concluída possa ser deduplicada pela Conversions API.
    const eventId = pixel("InitiateCheckout", conteudoDaData({ eventType, date: date!, guests, deposit: sinalComGas ?? quote?.deposit }));
    try { sessionStorage.setItem("lamonie:fb-checkout-id", eventId); } catch { /* noop */ }
    try {
      sessionStorage.setItem("lamonie:reserve", JSON.stringify({
        eventType, guests, date,
        price: totalComGas ?? quote?.price,          // total já com o gás, se incluído
        basePrice: quote?.price, gasFee,
        deposit: sinalComGas ?? quote?.deposit, depositPercent: quote?.depositPercent,
      }));
    } catch { /* noop */ }
    navigate("/reservar");
  }
}

/* ============================================================ subcomponentes */

/** Data "nobre" (sexta, sábado, domingo ou feriado) que o site aceita reservar. */
function isNobre(dISO: string, dow: number) {
  return (dow === 0 || dow === 5 || dow === 6 || isHoliday(dISO)) && isBookableDate(dISO);
}

/** Primeiro mês depois do visível com fim de semana livre (dentro do que já foi carregado). */
function proximoMesComVaga(busy: Set<string>, today: string, y: number, m: number, until: string | null) {
  if (!until) return null;
  for (let i = 1; i <= 12; i++) {
    const yy = y + Math.floor((m + i) / 12), mm = (m + i) % 12;
    if (iso(yy, mm, 1) > until) return null;
    const dias = new Date(yy, mm + 1, 0).getDate();
    for (let d = 1; d <= dias; d++) {
      const di = iso(yy, mm, d);
      if (di > until) break;
      if (di > today && isNobre(di, new Date(yy, mm, d).getDay()) && !busy.has(di)) return { y: yy, m: mm };
    }
  }
  return null;
}

/**
 * Topo da agenda: a próxima data livre em destaque e uma régua de meses com
 * quantos fins de semana ainda restam em cada um.
 *
 * Inspirado na agenda do Espaço Maljj, mas no jeito do Lamoniê: claro,
 * verde e dourado, mês em "folha de calendário". Responde de cara as duas
 * perguntas que faziam a pessoa pular mês a mês ("qual a próxima data livre?"
 * e "qual mês ainda tem vaga?"). Conta só sexta, sábado, domingo e feriado —
 * as datas que de fato acabam — e tudo vem da agenda real. Se a consulta
 * falha, nada disso aparece e o calendário segue normal.
 */
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type RadarMes = { y: number; m: number; total: number; livres: number };
/** Próxima data nobre livre e quantas restam por mês, a partir de amanhã. */
function computeRadar(today: string, until: string | null, busy: Set<string>): { meses: RadarMes[]; proxima: string | null } | null {
    if (!until) return null;
    const [ty, tm, td] = today.split("-").map(Number);
    const meses: RadarMes[] = [];
    let proxima: string | null = null;
    const cursor = new Date(ty, tm - 1, td + 1); // a partir de amanhã
    while (true) {
      const d = iso(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
      if (d > until || d > WINDOW_END) break;
      let mes = meses[meses.length - 1];
      if (!mes || mes.m !== cursor.getMonth()) { mes = { y: cursor.getFullYear(), m: cursor.getMonth(), total: 0, livres: 0 }; meses.push(mes); }
      if (isNobre(d, cursor.getDay())) {
        mes.total++;
        if (!busy.has(d)) { mes.livres++; if (!proxima) proxima = d; }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return { meses, proxima };
}

function AgendaRadar({ today, until, busy, viewYear, viewMonth, onPick, onMonth, wrap }: {
  today: string; until: string | null; busy: Set<string>;
  viewYear: number; viewMonth: number;
  onPick: (dISO: string) => void; onMonth: (y: number, m: number) => void;
  /** Desktop: meses em grade, sem rolagem lateral. */
  wrap?: boolean;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const dados = useMemo(() => computeRadar(today, until, busy), [today, until, busy]);

  useEffect(() => { if (dados) track("radar_view"); }, [dados != null]);

  // mantém o mês do calendário visível na régua
  useEffect(() => {
    if (wrap) return;
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-mes="${viewYear}-${viewMonth}"]`);
    el?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [viewYear, viewMonth, dados != null]);

  if (!dados) {
    return <div style={{ height: 152, marginBottom: 12, borderRadius: 18, background: `linear-gradient(90deg, ${PL.bg}, #EFEAE0, ${PL.bg})` }} />;
  }

  const anoAtual = Number(today.slice(0, 4));
  const proxima = dados.proxima;
  const proxFmt = proxima ? (() => { const t = fmtLong(proxima).replace(/ de \d{4}$/, ""); return t.charAt(0).toUpperCase() + t.slice(1); })() : null;

  return (
    <div style={{ marginBottom: 12 }}>
      <style>{`.lam-meses::-webkit-scrollbar { display: none }`}</style>

      {/* Próxima data livre */}
      {proxima && (
        <motion.button
          whileTap={{ scale: 0.98 }} onClick={() => onPick(proxima)}
          style={{
            width: "100%", display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer",
            padding: "12px 12px 12px 14px", borderRadius: 18, fontFamily: sans,
            background: PL.white, border: `1px solid ${PL.gold}66`,
            boxShadow: "0 6px 18px -12px rgba(31,77,58,.35)",
          }}
        >
          {/* folha de calendário com o dia */}
          <span style={{ width: 46, borderRadius: 11, overflow: "hidden", flexShrink: 0, border: `1px solid ${PL.border}`, textAlign: "center", background: PL.white }}>
            <span style={{ display: "block", background: PL.green, color: "#fff", fontSize: 9.5, fontWeight: 700, letterSpacing: ".08em", padding: "3px 0", textTransform: "uppercase" }}>
              {MES_CURTO[Number(proxima.slice(5, 7)) - 1]}
            </span>
            <span style={{ display: "block", fontFamily: serif, fontSize: 21, fontWeight: 800, color: PL.text, padding: "3px 0 4px", lineHeight: 1.1 }}>
              {Number(proxima.slice(8, 10))}
            </span>
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: ".08em", color: "#9A7B2C", textTransform: "uppercase", whiteSpace: "nowrap" }}>
              Próxima data livre
            </span>
            <span style={{ display: "block", fontFamily: serif, fontSize: 17, fontWeight: 800, color: PL.green, marginTop: 2, lineHeight: 1.2 }}>
              {proxFmt}
            </span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3, height: 36, padding: "0 13px", borderRadius: 999, background: PL.green, color: "#fff", fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
            Quero <ChevronRight size={15} />
          </span>
        </motion.button>
      )}

      {/* Régua de meses */}
      <div ref={stripRef} className="lam-meses" style={wrap
        ? { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7, marginTop: 12 }
        : { display: "flex", gap: 7, overflowX: "auto", margin: "10px -16px 0", padding: "2px 16px 4px", scrollbarWidth: "none" as any }}>
        {dados.meses.map(({ y, m, total, livres }) => {
          const ativo = y === viewYear && m === viewMonth;
          const lotado = total > 0 && livres === 0;
          const poucos = livres > 0 && livres <= 2;
          return (
            <button
              key={`${y}-${m}`} data-mes={`${y}-${m}`} onClick={() => onMonth(y, m)}
              aria-label={`${MONTHS[m]} de ${y}: ${lotado ? "fins de semana esgotados" : `${livres} ${livres === 1 ? "data livre" : "datas livres"}`}`}
              style={{
                flex: "0 0 auto", minWidth: wrap ? 0 : 62, padding: "7px 10px 8px", borderRadius: 14, cursor: "pointer", fontFamily: sans, textAlign: "center",
                border: `1.5px solid ${ativo ? PL.green : PL.border}`,
                background: ativo ? PL.green : PL.white,
                transition: "background .2s, border-color .2s",
              }}
            >
              <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: ativo ? "#fff" : PL.text, textTransform: "capitalize" as const }}>
                {MES_CURTO[m]}{y !== anoAtual ? ` ${String(y).slice(2)}` : ""}
              </span>
              <span style={{
                display: "block", fontSize: 10.5, marginTop: 1, fontWeight: 600, whiteSpace: "nowrap",
                color: ativo ? (lotado ? "#F5C6CC" : "#CFE3D7") : lotado ? "#B0424F" : poucos ? "#9A7B2C" : PL.greenLight,
              }}>
                {lotado ? "esgotado" : `${livres} ${livres === 1 ? "livre" : "livres"}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Alerta de escassez do mês visível.
 *
 * Muda de tom conforme a agenda enche, e o número vem da disponibilidade real
 * daquele mês — nada de contagem inventada ou cronômetro falso. Quando o mês
 * lota, o próprio alerta oferece o mês seguinte, para a pessoa não encarar um
 * beco sem saída e desistir.
 */
function ScarcityAlert({ mes, livres, total, onProximoMes }: {
  mes: string; livres: number; total: number; onProximoMes?: () => void;
}) {
  const proporcao = total > 0 ? livres / total : 1;
  const nivel: "esgotado" | "critico" | "atencao" | "tranquilo" =
    livres === 0 ? "esgotado"
      : livres <= 3 || proporcao <= 0.25 ? "critico"
      : proporcao <= 0.5 ? "atencao"
      : "tranquilo";

  useEffect(() => {
    if (nivel === "critico" || nivel === "esgotado") track("scarcity_alert");
  }, [nivel]);

  const cores = {
    esgotado:  { bg: "#FBE9EC", borda: "#D1495B33", texto: "#8E2F3D", forte: "#B0424F" },
    critico:   { bg: PL.cream, borda: `${PL.gold}55`, texto: "#7A6533", forte: "#5C4B1E" },
    atencao:   { bg: PL.cream, borda: `${PL.gold}44`, texto: "#7A6533", forte: "#5C4B1E" },
    tranquilo: { bg: `${PL.green}0A`, borda: `${PL.green}22`, texto: PL.textMuted, forte: PL.green },
  }[nivel];

  const ocupadas = total - livres;
  const titulo =
    nivel === "esgotado" ? `${mes} sem fins de semana livres`
      : nivel === "critico"
        ? (livres === 1
            ? `Só resta 1 data de fim de semana em ${mes}`
            : `Só restam ${livres} datas de fim de semana em ${mes}`)
        : `${livres} de ${total} datas de fim de semana livres em ${mes}`;

  const legenda =
    nivel === "esgotado" ? "Veja o mês seguinte ou fale com a gente para entrar na lista de espera."
      : nivel === "critico" ? "Sexta, sábado, domingo e feriado são os primeiros a sair. Garanta a sua."
      : nivel === "atencao" ? `${ocupadas} de ${total} já reservadas neste mês.`
      : "Ainda há boas opções neste mês.";

  const mostrarAcao = nivel === "esgotado" && !!onProximoMes;

  return (
    <div
      role="status"
      style={{
        marginBottom: 12, background: cores.bg, border: `1px solid ${cores.borda}`,
        borderRadius: 14, padding: "11px 13px",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 11 }}>
        <span style={{ flexShrink: 0, display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, background: "rgba(255,255,255,.6)", color: cores.forte }}>
          {nivel === "tranquilo" ? <CalendarDays size={17} /> : <Flame size={17} />}
        </span>

        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: cores.forte, lineHeight: 1.3 }}>{titulo}</p>
          <p style={{ fontSize: 11.5, color: cores.texto, marginTop: 2, lineHeight: 1.45 }}>{legenda}</p>
        </div>
      </div>

      {/* Barra de ocupação: mostra de relance o quanto do mês já saiu. */}
      {total > 0 && (
        <div style={{ marginTop: 9, height: 4, borderRadius: 9, background: "rgba(0,0,0,.07)", overflow: "hidden" }}>
          <div
            data-ocupacao={Math.round((1 - proporcao) * 100)}
            style={{ width: `${Math.round((1 - proporcao) * 100)}%`, height: "100%", borderRadius: 9, background: cores.forte, transition: "width .35s" }}
          />
        </div>
      )}

      {mostrarAcao && (
        <button
          onClick={onProximoMes}
          style={{ marginTop: 10, width: "100%", height: 40, borderRadius: 11, border: "none", cursor: "pointer", background: cores.forte, color: "#fff", fontWeight: 700, fontSize: 13, fontFamily: sans, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
        >
          Ver o próximo mês <ChevronRight size={15} />
        </button>
      )}
    </div>
  );
}

function GuestPicker({ date, eventType, guests, onPick }: { date: string; eventType: string; guests: number | null; onPick: (g: number) => void }) {
  const modality = getModality(date, eventType);
  const cap = GUEST_CAP[modality];
  const tiers = guestTiers(modality);

  // Três faixas prontas em toda modalidade, terminando no teto da data: um
  // toque resolve a maioria dos casos. O campo livre aparece a pedido, para
  // quem quer um número exato — sempre limitado ao teto da data (não há mais
  // orçamento sob medida para grupos maiores).
  const isTier = !!guests && tiers.includes(guests);
  const [custom, setCustom] = useState(() => !!guests && !isTier);

  // Trocar data ou tipo de evento muda a modalidade e, com ela, as faixas.
  // Sem isto, "até 60" de uma segunda ficaria marcado num sábado — e um número
  // acima do novo teto deixaria a pessoa sem como seguir.
  useEffect(() => {
    setCustom(false);
    if (guests && guests > cap) onPick(cap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modality]);

  return (
    <div>
      <label style={fieldLbl}>
        Quantidade de convidados{" "}
        <span style={{ color: PL.textLight, fontWeight: 500 }}>(até {cap})</span>
      </label>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        {tiers.map((g) => (
          <button
            key={g}
            onClick={() => { setCustom(false); onPick(g); }}
            style={chip(!custom && guests === g)}
          >
            até {g}
          </button>
        ))}
      </div>

      {custom ? (
        <div style={{ marginTop: 9 }}>
          <input
            type="number" min={1} max={cap} value={guests ?? ""} placeholder={`ex.: ${cap}`}
            aria-label="Quantidade de convidados"
            onChange={(e) => {
              const n = Math.max(0, Math.floor(Number(e.target.value)) || 0);
              onPick(Math.min(n, cap));
            }}
            style={inputBox}
          />
          <button
            onClick={() => { setCustom(false); onPick(tiers[tiers.length - 1]); }}
            style={{ marginTop: 7, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: sans, fontSize: 12.5, color: PL.textMuted, textDecoration: "underline", textUnderlineOffset: 3 }}
          >
            Voltar para as faixas
          </button>
        </div>
      ) : (
        <button
          onClick={() => { track("guests_custom_open"); setCustom(true); }}
          style={{ marginTop: 9, width: "100%", height: 44, borderRadius: 12, cursor: "pointer", border: `1.5px dashed ${PL.green}44`, background: "transparent", color: PL.green, fontWeight: 600, fontSize: 13, fontFamily: sans }}
        >
          Outra quantidade
        </button>
      )}

      <p style={{ fontSize: 12, color: PL.textMuted, marginTop: 8, lineHeight: 1.5 }}>{capNote(modality)}</p>
    </div>
  );
}

function ActionCard({ icon, title, desc, onClick, highlight }: { icon: React.ReactNode; title: string; desc: string; onClick: () => void; highlight?: boolean }) {
  return (
    <motion.button whileTap={{ scale: 0.98 }} onClick={onClick}
      style={{
        display: "flex", alignItems: "center", gap: 14, padding: 16, borderRadius: 18, cursor: "pointer", textAlign: "left", width: "100%",
        background: highlight ? `linear-gradient(135deg, ${PL.green} 0%, #17402F 100%)` : PL.white,
        border: highlight ? "none" : `1px solid ${PL.border}`,
        color: highlight ? "#fff" : PL.text,
        boxShadow: highlight ? "0 12px 28px -12px rgba(31,77,58,.5)" : "0 1px 3px rgba(0,0,0,.04)",
      }}>
      <div style={{ width: 46, height: 46, borderRadius: 13, display: "grid", placeItems: "center", flexShrink: 0, background: highlight ? "rgba(255,255,255,.14)" : `${PL.green}0F`, color: highlight ? PL.gold : PL.green }}>{icon}</div>
      <div style={{ flex: 1 }}>
        <p style={{ fontSize: 15.5, fontWeight: 700 }}>{title}</p>
        <p style={{ fontSize: 12.5, color: highlight ? "#CFE3D7" : PL.textMuted, marginTop: 2, lineHeight: 1.4 }}>{desc}</p>
      </div>
      <ChevronRight size={18} color={highlight ? "rgba(255,255,255,.6)" : PL.textLight} />
    </motion.button>
  );
}

function MapModal({ onClose }: { onClose: () => void }) {
  const q = encodeURIComponent(`${VENUE.name} ${VENUE.address}`);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(17,24,39,.55)", display: "grid", placeItems: "end center", padding: 0 }}>
      <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 320, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", width: "100%", maxWidth: 640, borderRadius: "24px 24px 0 0", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px" }}>
          <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green }}>Onde ficamos</p>
          <button onClick={onClose} style={{ border: "none", background: "#F2F4F1", width: 34, height: 34, borderRadius: 999, display: "grid", placeItems: "center", cursor: "pointer" }}><X size={17} /></button>
        </div>
        <iframe title="mapa" width="100%" height="300" style={{ border: 0, display: "block" }} loading="lazy"
          src={`https://www.google.com/maps?q=${q}&z=15&output=embed`} />
        <div style={{ padding: 16 }}>
          <p style={{ fontSize: 13.5, color: PL.text, marginBottom: 12 }}>{VENUE.address}</p>
          <div style={{ display: "flex", gap: 10 }}>
            <a href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noopener noreferrer" style={{ flex: 1, height: 46, borderRadius: 12, background: PL.green, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, fontWeight: 700, fontSize: 13.5, textDecoration: "none" }}><MapPin size={16} /> Google Maps</a>
            <a href={`https://waze.com/ul?q=${q}`} target="_blank" rel="noopener noreferrer" style={{ flex: 1, height: 46, borderRadius: 12, border: `1px solid ${PL.border}`, color: PL.green, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, fontWeight: 700, fontSize: 13.5, textDecoration: "none" }}>Waze</a>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

const GALLERY = [
  { emoji: "🌳", title: "Parte externa", photos: ["/images/galeria/externa-1.jpeg", "/images/galeria/externa-2.jpeg", "/images/galeria/externa-3.jpeg", "/images/galeria/externa-4.jpeg", "/images/galeria/externa-5.jpeg", "/images/galeria/externa-6.jpeg"] },
  { emoji: "🏛️", title: "Parte interna", photos: ["/images/galeria/interna-1.jpeg", "/images/galeria/interna-2.jpeg", "/images/galeria/interna-3.jpeg", "/images/galeria/interna-4.jpeg"] },
  { emoji: "💄", title: "Quarto da noiva", photos: ["/images/galeria/noiva-1.jpeg", "/images/galeria/noiva-2.jpeg", "/images/galeria/noiva-3.jpeg"] },
  { emoji: "🏊", title: "Piscina / gourmet", photos: ["/images/galeria/piscina-1.jpeg", "/images/galeria/piscina-2.jpeg", "/images/galeria/piscina-3.jpeg", "/images/galeria/gourmet-1.jpeg", "/images/galeria/gourmet-2.jpeg"] },
  // Banheiro é pergunta recorrente de quem aluga espaço — melhor mostrar que explicar.
  { emoji: "🚻", title: "Banheiros", photos: ["/images/galeria/banheiro-1.jpeg", "/images/galeria/banheiro-2.jpeg"] },
];
const VIDEOS = ["/videos/galeria/video-1.mp4", "/videos/galeria/video-2.mp4"];

/** Capa do card 360°: escolhe a foto da galeria que combina com o ambiente. */
function panoCover(title: string, i: number): string {
  const t = (title || "").toLowerCase();
  if (/piscina|gourmet|churrasq/.test(t)) return "/images/galeria/piscina-1.jpeg";
  if (/noiva|suíte|suite/.test(t)) return "/images/galeria/noiva-1.jpeg";
  if (/interna|coberta|salão|salao/.test(t)) return "/images/galeria/interna-1.jpeg";
  if (/jardim|passarela|externa|gramado|verde/.test(t)) return "/images/galeria/externa-1.jpeg";
  return GALLERY[i % GALLERY.length].photos[0];
}

/** Total de mídias da galeria, usado nos textos (número real, não "várias fotos"). */
const GALLERY_COUNT = GALLERY.reduce((n, c) => n + c.photos.length, 0) + VIDEOS.length;
/** Seis capas para a tira: uma de cada ambiente, para mostrar variedade de relance. */
const GALLERY_STRIP = [
  GALLERY[0].photos[0], GALLERY[3].photos[0], GALLERY[1].photos[0],
  GALLERY[2].photos[0], GALLERY[0].photos[4], GALLERY[4].photos[0],
];

/**
 * Tira de fotos que abre a tela do espaço.
 *
 * É o primeiro elemento antes do preço: a decisão de "vale a pena?" começa
 * pelos olhos. Rolagem horizontal em vez de grade porque a grade empurraria
 * todo o resto (incluso, prova social) para muito abaixo da dobra.
 */
function PhotoStrip({ onOpenAll }: { onOpenAll: () => void }) {
  return (
    <div>
      <div
        style={{
          display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4,
          scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch",
          scrollbarWidth: "none", marginInline: -16, paddingInline: 16,
        }}
      >
        {GALLERY_STRIP.map((src) => (
          <motion.button
            key={src} whileTap={{ scale: 0.97 }} onClick={onOpenAll}
            aria-label="Abrir a galeria completa"
            style={{
              flex: "0 0 auto", width: 132, height: 168, padding: 0, cursor: "pointer",
              border: "none", borderRadius: 16, overflow: "hidden", background: "#EEE",
              scrollSnapAlign: "start",
            }}
          >
            <img src={src} alt="" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          </motion.button>
        ))}
        <motion.button
          whileTap={{ scale: 0.97 }} onClick={onOpenAll}
          style={{
            flex: "0 0 auto", width: 132, height: 168, cursor: "pointer", scrollSnapAlign: "start",
            border: `1.5px dashed ${PL.green}33`, borderRadius: 16, background: `${PL.green}08`,
            color: PL.green, fontFamily: sans, fontWeight: 700, fontSize: 13,
            display: "grid", placeItems: "center", gap: 4, alignContent: "center",
          }}
        >
          <Images size={22} />
          <span>Ver todas</span>
          <span style={{ fontSize: 11.5, fontWeight: 500, color: PL.textMuted }}>{GALLERY_COUNT} fotos e vídeos</span>
        </motion.button>
      </div>
      <p style={{ fontSize: 11.5, color: PL.textLight, marginTop: 7, textAlign: "center" }}>
        Arraste para ver mais · toque para abrir a galeria
      </p>
    </div>
  );
}

/**
 * Capacidade limitada, dita com número.
 *
 * "Um evento por dia" não é frase de marketing: em 102 contratos não existe
 * nenhuma data com dois eventos, e a agenda bloqueia o dia inteiro ao reservar.
 */
function ExclusivityNote({ cap }: { cap: number }) {
  return (
    <div style={{ ...card, display: "flex", alignItems: "center", gap: 13, background: PL.cream, border: `1px solid ${PL.gold}44` }}>
      <span style={{ width: 42, height: 42, borderRadius: 12, flexShrink: 0, background: "rgba(255,255,255,.65)", display: "grid", placeItems: "center", color: "#7A6533" }}>
        <Lock size={20} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 14, fontWeight: 700, color: "#5C4B1E" }}>Um evento por dia. A data é só sua.</p>
        <p style={{ fontSize: 12.5, color: "#7A6533", marginTop: 2, lineHeight: 1.45 }}>
          Não dividimos o espaço entre dois eventos. Os 520m² ficam reservados para você e seus
          até {cap} convidados durante as 12 horas.
        </p>
      </div>
    </div>
  );
}

/**
 * Ancoragem de valor: o mesmo preço dito na unidade que a pessoa compara.
 *
 * R$ 950 parece um número solto; "R$ 7,92 por convidado" entra na mesma escala
 * mental do bolo e do salgado. Os dois números saem da própria cotação — nada
 * de comparação inventada com concorrente.
 *
 * A taxa de gás aparece aqui de propósito: custo inesperado no fim do processo
 * é a maior causa de abandono, e R$ 40 dito na hora certa constrói confiança.
 */
/**
 * O que já está no valor e o gás opcional.
 *
 * Antes havia "valor por convidado" — tirado a pedido do dono. O gás era só um
 * aviso de cobrança à parte; agora a pessoa já o inclui na reserva, ele entra
 * no total, no sinal e no contrato, e a dona pode mudar depois no CRM.
 */
function GasOption({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <div style={{ ...card, padding: 0, overflow: "hidden" }}>
      <p style={{ fontSize: 12.5, color: PL.textMuted, padding: "13px 15px", lineHeight: 1.5 }}>
        <b style={{ color: PL.text }}>Já está no valor:</b> piscina, churrasqueira, cozinha equipada, som
        e as 12 horas de uso do espaço.
      </p>
      <button
        type="button" role="switch" aria-checked={on} onClick={onToggle}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 15px",
          border: "none", borderTop: `1px solid ${PL.border}`, cursor: "pointer", textAlign: "left",
          background: on ? `${PL.green}0D` : PL.bg, fontFamily: sans, transition: "background .2s",
        }}
      >
        <span style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: "grid", placeItems: "center", background: on ? PL.green : "#fff", color: on ? "#fff" : PL.green, border: `1px solid ${on ? PL.green : PL.border}`, transition: "all .2s" }}>
          <Flame size={18} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: PL.text }}>Vai usar o fogão industrial?</span>
          <span style={{ display: "block", fontSize: 12, color: PL.textMuted, marginTop: 1, lineHeight: 1.4 }}>
            Inclua o gás agora por {money(GAS_FEE)} e ele já entra no contrato.
          </span>
        </span>
        {/* chave liga/desliga */}
        <span aria-hidden style={{ width: 44, height: 26, borderRadius: 99, flexShrink: 0, position: "relative", background: on ? PL.green : "#D5D0C6", transition: "background .2s" }}>
          <span style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: 99, background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.2)", transition: "left .2s" }} />
        </span>
      </button>
    </div>
  );
}

/**
 * Lista única de mídias, na mesma ordem em que aparecem na página: todas as
 * fotos por ambiente e, no fim, os vídeos. É o que permite passar da última
 * foto direto para o primeiro vídeo dentro do visualizador.
 */
type Media = { kind: "photo" | "video"; src: string; label: string };
const MEDIA: Media[] = [
  ...GALLERY.flatMap((c) => c.photos.map((src) => ({ kind: "photo" as const, src, label: c.title }))),
  ...VIDEOS.map((src, i) => ({ kind: "video" as const, src, label: `Vídeo ${i + 1}` })),
];
const mediaIndex = (src: string) => MEDIA.findIndex((m) => m.src === src);

/**
 * Visualizador em tela cheia.
 *
 * Antes eram dois modais separados — um de foto, um de vídeo — e nenhum tinha
 * como sair a não ser tocando no fundo escuro, o que ninguém adivinha. Agora é
 * um só: X visível, setas, arraste para o lado e teclado, percorrendo fotos e
 * vídeos como uma sequência contínua.
 */
function MediaViewer({ index, onIndex, onClose }: {
  index: number; onIndex: (i: number) => void; onClose: () => void;
}) {
  const item = MEDIA[index];
  const temAnterior = index > 0;
  const temProxima = index < MEDIA.length - 1;
  // Direção da entrada, para a foto nova deslizar do lado certo.
  const [dir, setDir] = useState(0);

  const ir = useCallback((delta: number) => {
    const alvo = index + delta;
    if (alvo < 0 || alvo >= MEDIA.length) return;
    setDir(delta);
    onIndex(alvo);
  }, [index, onIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") ir(1);
      else if (e.key === "ArrowLeft") ir(-1);
    };
    window.addEventListener("keydown", onKey);
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = anterior; };
  }, [ir, onClose]);

  // Deixa a foto vizinha pronta antes de a pessoa pedir por ela.
  useEffect(() => {
    [index - 1, index + 1].forEach((i) => {
      const m = MEDIA[i];
      if (m?.kind === "photo") { const img = new Image(); img.src = m.src; }
    });
  }, [index]);

  const seta = (lado: "esq" | "dir"): React.CSSProperties => ({
    position: "absolute", top: "50%", transform: "translateY(-50%)",
    [lado === "esq" ? "left" : "right"]: 10,
    width: 44, height: 44, borderRadius: 999, border: "none", cursor: "pointer",
    background: "rgba(12,20,16,.55)", backdropFilter: "blur(6px)", color: "#fff",
    display: "grid", placeItems: "center", zIndex: 2,
  });

  return (
    <motion.div
      role="dialog" aria-modal="true" aria-label={`${item.label}, ${index + 1} de ${MEDIA.length}`}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}
      /* Fundo opaco de propósito: a 96% a barra fixa da página aparecia por trás
         e competia com a legenda do visualizador. */
      style={{ position: "fixed", inset: 0, zIndex: 95, background: "#070B09", fontFamily: sans }}
    >
      {/* Cabeçalho: onde estou e como saio. */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute", top: 0, left: 0, right: 0, zIndex: 3,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "calc(10px + env(safe-area-inset-top)) 12px 10px",
          background: "linear-gradient(180deg, rgba(6,10,8,.75) 0%, rgba(6,10,8,0) 100%)",
        }}
      >
        <span style={{ color: "rgba(255,255,255,.85)", fontSize: 12.5, fontWeight: 600, paddingLeft: 6 }}>
          {index + 1} / {MEDIA.length}
          <span style={{ color: "rgba(255,255,255,.5)", fontWeight: 500 }}> · {item.label}</span>
        </span>
        <button
          onClick={onClose} aria-label="Fechar"
          style={{
            width: 40, height: 40, borderRadius: 999, border: "none", cursor: "pointer",
            background: "rgba(255,255,255,.14)", backdropFilter: "blur(6px)", color: "#fff",
            display: "grid", placeItems: "center",
          }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Palco */}
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: "62px 14px 58px" }}>
        <AnimatePresence mode="wait" initial={false}>
          {item.kind === "photo" ? (
            <motion.img
              key={item.src}
              src={item.src} alt={item.label} draggable={false}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, x: dir * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -40 }}
              transition={{ duration: 0.18 }}
              drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.16} dragMomentum={false}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60 || info.velocity.x < -450) ir(1);
                else if (info.offset.x > 60 || info.velocity.x > 450) ir(-1);
              }}
              style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 14, objectFit: "contain", touchAction: "pan-y" }}
            />
          ) : (
            /* No vídeo o arraste sai de cena: ele brigaria com a barra de
               progresso. As setas continuam ali para seguir ou voltar. */
            <motion.video
              key={item.src}
              src={item.src} controls autoPlay playsInline
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 14, background: "#000" }}
            />
          )}
        </AnimatePresence>
      </div>

      {temAnterior && (
        <button onClick={(e) => { e.stopPropagation(); ir(-1); }} aria-label="Anterior" style={seta("esq")}>
          <ChevronLeft size={22} />
        </button>
      )}
      {temProxima && (
        <button onClick={(e) => { e.stopPropagation(); ir(1); }} aria-label="Próxima" style={seta("dir")}>
          <ChevronRight size={22} />
        </button>
      )}

      <p
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute", left: 0, right: 0, bottom: "calc(14px + env(safe-area-inset-bottom))",
          textAlign: "center", fontSize: 11.5, color: "rgba(255,255,255,.45)",
        }}
      >
        {item.kind === "photo" ? "Arraste para o lado ou use as setas" : "Use as setas para continuar"}
      </p>
    </motion.div>
  );
}

function PhotoGallery({ panos = [], onOpenTour, cols = 2 }: { panos?: { url: string; title: string }[]; onOpenTour?: (i: number) => void; cols?: number }) {
  const [viewer, setViewer] = useState<number | null>(null);
  return (
    <>
      <div style={{ display: "grid", gap: 16 }}>
        {/* Tour 360° primeiro: é a mídia que mais aproxima da decisão. */}
        {panos.length > 0 && onOpenTour && (
          <div>
            <p style={{ fontSize: 14, fontWeight: 700, color: PL.green, marginBottom: 8 }}>🔭 Tour virtual 360°</p>
            <div style={{ display: "grid", gridTemplateColumns: panos.length > 1 ? "1fr 1fr" : "1fr", gap: 8 }}>
              {panos.map((pn, i) => (
                <div key={pn.url}>
                  <Tour360Card cover={panoCover(pn.title, i)} onOpen={() => onOpenTour(i)} />
                  <p style={{ fontSize: 11.5, color: PL.textMuted, marginTop: 5, textAlign: "center" }}>{pn.title}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {GALLERY.map((cat) => (
          <div key={cat.title}>
            <p style={{ fontSize: 14, fontWeight: 700, color: PL.green, marginBottom: 8 }}>{cat.emoji} {cat.title}</p>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 8 }}>
              {cat.photos.map((p) => (
                <motion.img key={p} src={p} alt={cat.title} loading="lazy" whileTap={{ scale: 0.97 }} onClick={() => setViewer(mediaIndex(p))}
                  style={{ width: "100%", height: cols > 2 ? 190 : 120, objectFit: "cover", borderRadius: 14, cursor: "pointer", background: "#EEE" }} />
              ))}
            </div>
          </div>
        ))}

        {/* Vídeos: existiam só em /galeria, que quase não recebe tráfego. */}
        <div>
          <p style={{ fontSize: 14, fontWeight: 700, color: PL.green, marginBottom: 8 }}>🎥 Vídeos</p>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 8 }}>
            {VIDEOS.map((v) => (
              <motion.button key={v} whileTap={{ scale: 0.97 }} onClick={() => setViewer(mediaIndex(v))}
                style={{ position: "relative", border: "none", padding: 0, borderRadius: 14, overflow: "hidden", cursor: "pointer", background: "#000", aspectRatio: "9 / 16" }}>
                <video src={`${v}#t=0.4`} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(0,0,0,.18)" }}>
                  <span style={{ width: 46, height: 46, borderRadius: 999, background: "rgba(255,255,255,.92)", display: "grid", placeItems: "center" }}>
                    <Play size={20} color={PL.green} fill={PL.green} style={{ marginLeft: 3 }} />
                  </span>
                </span>
              </motion.button>
            ))}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {viewer !== null && (
          <MediaViewer key="viewer" index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
        )}
      </AnimatePresence>
    </>
  );
}

/* Splash de abertura — logo do Lamoniê + 3 pontos, fundo branco. */
function Splash() {
  return (
    <motion.div
      initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: "easeInOut" }}
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "#FFFFFF", display: "grid", placeItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26 }}>
        <motion.img
          src="/images/logo-lamonie.png" alt="Espaço Lamoniê"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          style={{ width: 168, height: 168, objectFit: "contain" }}
        />
        <div style={{ display: "flex", gap: 9 }}>
          {[0, 1, 2].map((i) => (
            <motion.span key={i}
              animate={{ y: [0, -7, 0], opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut", delay: i * 0.15 }}
              style={{ width: 9, height: 9, borderRadius: 999, background: PL.gold }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
}

/**
 * Topo do site, fixo durante todo o scroll.
 *
 * A marca leva de volta ao começo; o botão à direita abre o WhatsApp — é o
 * único canal de dúvida do funil, sempre à vista em vez de repetido no fim de
 * cada tela. (A raiz da página usa overflow-x: clip, e não hidden, porque
 * hidden cria um contêiner de rolagem e o sticky deixa de grudar no topo.)
 */
function TopBar({ onHome, wide }: { onHome: () => void; wide?: boolean }) {
  const waHref = waLink("Olá! Vim pelo site do Espaço Lamoniê e quero tirar uma dúvida.");
  return (
    <div style={{ position: "sticky", top: 0, zIndex: 50 }}>
      <div style={{ height: 3, background: `linear-gradient(90deg, ${PL.green}, ${PL.greenLight})` }} />
      <header style={{ background: `${PL.white}F0`, backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}` }}>
        <div className="mx-auto py-3 flex items-center justify-between gap-3" style={{ maxWidth: wide ? 1160 : 448, paddingInline: wide ? 32 : 20 }}>
          <button
            onClick={onHome} aria-label="Voltar ao início do site"
            className="flex items-center gap-3.5 text-left"
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}
          >
            <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-10 w-10 rounded-2xl object-contain p-1" style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: `0 2px 8px ${PL.green}22` }} />
            <div>
              <h1 className="text-sm font-bold tracking-tight" style={{ fontFamily: serif, color: PL.green }}>Espaço Lamoniê</h1>
              <p className="text-[10px] font-medium tracking-widest uppercase" style={{ color: PL.textLight }}>Reserve sua data</p>
            </div>
          </button>
          <a
            href={waHref} target="_blank" rel="noopener noreferrer"
            onClick={() => track("whatsapp_click")}
            aria-label="Falar com a gente no WhatsApp"
            style={{
              display: "inline-flex", alignItems: "center", gap: 7, height: 40, padding: "0 14px 0 12px",
              borderRadius: 999, background: PL.green, color: "#fff", textDecoration: "none",
              fontFamily: sans, fontSize: 13, fontWeight: 700, flexShrink: 0,
              boxShadow: `0 6px 16px -8px ${PL.green}`,
            }}
          >
            <MessageCircle size={17} /> Mensagem
          </a>
        </div>
      </header>
    </div>
  );
}

function Stepper({ step }: { step: Step }) {
  const order: Step[] = ["space", "agenda", "event", "quote"];
  // A galeria é um desvio, não um passo: mantém aceso o ponto de onde a pessoa veio.
  const idx = Math.min(order.indexOf(step === "photos" ? "space" : step), order.length - 1);
  return (
    <div style={{ display: "flex", gap: 6, justifyContent: "center", margin: "10px 0 22px" }}>
      {order.map((_, i) => (
        <div key={i} style={{ height: 4, width: i === idx ? 26 : 16, borderRadius: 9, background: i <= idx ? PL.green : `${PL.green}22`, transition: "all .3s" }} />
      ))}
    </div>
  );
}

function Heading({ title, subtitle, big }: { title: string; subtitle: string; big?: boolean }) {
  return (
    <div style={{ textAlign: "center", marginBottom: big ? 26 : 18 }}>
      <h1 style={{ fontFamily: serif, fontSize: big ? 34 : 25, fontWeight: 800, color: PL.green, lineHeight: 1.15 }}>{title}</h1>
      <p style={{ fontSize: 13.5, color: PL.textMuted, marginTop: 6 }}>{subtitle}</p>
    </div>
  );
}

function WindowNotice({ is2028 }: { is2028: boolean }) {
  return (
    <div style={{ textAlign: "center", padding: "26px 14px" }}>
      <div style={{ width: 54, height: 54, borderRadius: 16, background: `${PL.gold}22`, display: "grid", placeItems: "center", margin: "0 auto 14px" }}>
        <CalendarDays size={26} color={PL.gold} />
      </div>
      <p style={{ fontSize: 14, color: PL.text, lineHeight: 1.6 }}>Ainda não abrimos a agenda para <b>2028 em diante</b>.<br />Fique de olho — em breve teremos novidades. 💚</p>
    </div>
  );
}

function Legend({ blackFriday }: { blackFriday?: boolean }) {
  const item = (color: string, label: string) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: PL.textMuted }}>
      <span style={{ width: 8, height: 8, borderRadius: 9, background: color }} /> {label}
    </span>
  );
  return (
    <div style={{ display: "flex", gap: 14, justifyContent: "center", marginTop: 14, flexWrap: "wrap" }}>
      {item(PL.green, "Disponível")}
      {item("#D1495B", "Reservado")}
      {item(PL.gold, "Feriado")}
      {blackFriday && item("#F1CF5E", "Black Friday")}
    </div>
  );
}

/* ================================================ abertura (espaço) e desktop */

/** Computador ou tablet deitado: a partir de 1024px o site troca para o layout largo. */
const DESKTOP_QUERY = "(min-width: 1024px)";
function useIsDesktop() {
  const [v, setV] = useState(() => typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const f = () => setV(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return v;
}

/** "sex, 27 de nov" — cabe na barra fixa do celular. */
function dataCurta(dISO: string) {
  const [y, m, d] = dISO.split("-").map(Number);
  const wd = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(y, m - 1, d).getDay()];
  return `${wd}, ${d} de ${MES_CURTO[m - 1]}`;
}

/**
 * Abertura no celular: a foto que mais vende (piscina) com a promessa do
 * espaço por cima. Antes a primeira tela era o calendário — quem chegava do
 * Instagram tinha de escolher uma data antes de ver o lugar.
 */
function SpaceHero({ onPhotos }: { onPhotos: () => void }) {
  return (
    <div className="lam-foto-wrap" style={{ position: "relative", height: 300, borderRadius: 22, overflow: "hidden", background: "#22382D" }}>
      <img className="lam-foto" src="/images/galeria/piscina-1.jpeg" alt="Piscina e área gourmet do Espaço Lamoniê" decoding="async"
        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(10,24,17,0) 35%, rgba(10,24,17,.82) 100%)" }} />
      <button onClick={onPhotos} style={{
        position: "absolute", top: 12, right: 12, display: "inline-flex", alignItems: "center", gap: 6,
        height: 34, padding: "0 12px", borderRadius: 999, border: "none", cursor: "pointer",
        background: "rgba(255,255,255,.94)", color: PL.green, fontFamily: sans, fontSize: 12.5, fontWeight: 700,
      }}>
        <Images size={15} /> {GALLERY_COUNT} fotos
      </button>
      <div style={{ position: "absolute", left: 18, right: 18, bottom: 16, color: "#fff" }}>
        <p style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase", color: "#E7D6A3" }}>
          Ribeirão das Neves · MG
        </p>
        <h1 style={{ fontFamily: serif, fontSize: 26, fontWeight: 800, color: "#fff", lineHeight: 1.12, marginTop: 5, textShadow: "0 2px 14px rgba(0,0,0,.35)", textWrap: "balance" as any }}>
          Piscina, área verde e 12 horas só para o seu evento
        </h1>
      </div>
    </div>
  );
}

/** Mosaico de fotos do desktop: uma grande e quatro menores, tudo abre a galeria. */
const MOSAIC = [
  "/images/galeria/piscina-1.jpeg", "/images/galeria/externa-2.jpeg", "/images/galeria/interna-3.jpeg",
  "/images/galeria/gourmet-1.jpeg", "/images/galeria/noiva-1.jpeg",
];
function PhotoMosaic({ onOpenAll }: { onOpenAll: () => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 8, height: 470, borderRadius: 22, overflow: "hidden" }}>
      {MOSAIC.map((src, i) => (
        <button key={src} onClick={onOpenAll} className="lam-foto-wrap" aria-label="Abrir a galeria de fotos"
          style={{ position: "relative", gridRow: i === 0 ? "span 2" : undefined, padding: 0, border: "none", cursor: "pointer", overflow: "hidden", background: "#E8E4DB" }}>
          <img className="lam-foto" src={src} alt="" decoding="async" loading={i === 0 ? "eager" : "lazy"}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          {i === MOSAIC.length - 1 && (
            <span style={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center", alignContent: "center", gap: 4,
              background: "rgba(16,36,27,.55)", color: "#fff", fontFamily: sans,
            }}>
              <Images size={22} />
              <span style={{ fontSize: 15, fontWeight: 700 }}>+{GALLERY_COUNT - MOSAIC.length} fotos e vídeos</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * O próximo passo da abertura: próxima data livre + "Ver datas livres".
 * No desktop fica preso na lateral enquanto a pessoa rola as fotos; no
 * celular aparece logo abaixo da foto de capa (versão compacta).
 */
function BookingCard({ proxima, meses, today, onAgenda, onPick, compact }: {
  proxima: string | null; meses: RadarMes[]; today: string;
  onAgenda: () => void; onPick: (dISO: string) => void; compact?: boolean;
}) {
  const anoAtual = Number(today.slice(0, 4));
  const carregando = meses.length === 0;
  const proxFmt = proxima ? (() => { const t = fmtLong(proxima).replace(/ de \d{4}$/, ""); return t.charAt(0).toUpperCase() + t.slice(1); })() : null;
  return (
    <div style={{ ...card, padding: compact ? 14 : 22, boxShadow: compact ? card.boxShadow : "0 18px 40px -24px rgba(31,77,58,.35)" }}>
      {!compact && (
        <>
          <p style={eyebrow}>Passo 1 · Sua data</p>
          <p style={{ fontFamily: serif, fontSize: 24, fontWeight: 800, color: PL.green, marginTop: 4, lineHeight: 1.15 }}>Escolha a data do seu evento</p>
          <p style={{ fontSize: 13.5, color: PL.textMuted, marginTop: 6, lineHeight: 1.5 }}>Veja as datas livres e o valor na hora, sem precisar chamar ninguém.</p>
        </>
      )}

      {carregando ? (
        <div style={{ height: 58, borderRadius: 14, marginTop: compact ? 0 : 16, background: `linear-gradient(90deg, ${PL.bg}, #EFEAE0, ${PL.bg})` }} />
      ) : proxima ? (
        <button onClick={() => onPick(proxima)} style={{
          width: "100%", display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer",
          marginTop: compact ? 0 : 16, padding: 10, borderRadius: 14, fontFamily: sans,
          background: PL.cream, border: `1px solid ${PL.gold}55`,
        }}>
          <span style={{ width: 44, borderRadius: 10, overflow: "hidden", flexShrink: 0, border: `1px solid ${PL.border}`, textAlign: "center", background: PL.white }}>
            <span style={{ display: "block", background: PL.green, color: "#fff", fontSize: 9.5, fontWeight: 700, letterSpacing: ".08em", padding: "2px 0", textTransform: "uppercase" }}>
              {MES_CURTO[Number(proxima.slice(5, 7)) - 1]}
            </span>
            <span style={{ display: "block", fontFamily: serif, fontSize: 19, fontWeight: 800, color: PL.text, padding: "2px 0 3px", lineHeight: 1.1 }}>
              {Number(proxima.slice(8, 10))}
            </span>
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 10, fontWeight: 700, letterSpacing: ".08em", color: "#9A7B2C", textTransform: "uppercase" }}>Próxima data livre</span>
            <span style={{ display: "block", fontFamily: serif, fontSize: 16, fontWeight: 800, color: PL.green, marginTop: 1, lineHeight: 1.2 }}>{proxFmt}</span>
          </span>
          <ChevronRight size={18} color={PL.green} />
        </button>
      ) : null}

      {!compact && !carregando && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 12 }}>
          {meses.slice(0, 4).map(({ y, m, total, livres }) => {
            const lotado = total > 0 && livres === 0;
            return (
              <div key={`${y}-${m}`} style={{ textAlign: "center", padding: "7px 4px", borderRadius: 11, background: PL.bg, border: `1px solid ${PL.border}` }}>
                <p style={{ fontSize: 12.5, fontWeight: 700, textTransform: "capitalize" }}>{MES_CURTO[m]}{y !== anoAtual ? ` ${String(y).slice(2)}` : ""}</p>
                <p style={{ fontSize: 10.5, fontWeight: 600, color: lotado ? "#B0424F" : livres <= 2 ? "#9A7B2C" : PL.greenLight }}>
                  {lotado ? "esgotado" : `${livres} ${livres === 1 ? "livre" : "livres"}`}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <button onClick={onAgenda} style={{ ...primaryBtn(true), width: "100%", flex: "none", height: compact ? 50 : 54, marginTop: 12, fontSize: 15 }}>
        <CalendarDays size={18} /> Ver datas livres
      </button>
      <p style={{ fontSize: 11.5, color: PL.textMuted, textAlign: "center", marginTop: 9, lineHeight: 1.45 }}>
        {compact ? "Nada é cobrado para consultar · agenda até dez/2027" : "Nada é cobrado para consultar. Agenda aberta até dezembro de 2027."}
      </p>
    </div>
  );
}

/** Localização à vista na abertura (antes ficava escondida num botão). */
function LocationCard({ wide }: { wide?: boolean }) {
  const q = encodeURIComponent(`${VENUE.name} ${VENUE.address}`);
  const botoes = (
    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
      <a href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noopener noreferrer" style={{ flex: 1, height: 42, borderRadius: 12, background: PL.green, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, fontWeight: 700, fontSize: 13, textDecoration: "none", fontFamily: sans }}><MapPin size={15} /> Google Maps</a>
      <a href={`https://waze.com/ul?q=${q}`} target="_blank" rel="noopener noreferrer" style={{ flex: 1, height: 42, borderRadius: 12, border: `1px solid ${PL.border}`, background: "#fff", color: PL.green, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13, textDecoration: "none", fontFamily: sans }}>Waze</a>
    </div>
  );
  const mapa = (
    <iframe title="Mapa do Espaço Lamoniê" loading="lazy" src={`https://www.google.com/maps?q=${q}&z=15&output=embed`}
      style={{ border: 0, display: "block", width: "100%", height: wide ? "100%" : 180, minHeight: wide ? 220 : undefined, borderRadius: 14, background: "#E8E4DB" }} />
  );
  return (
    <div style={{ ...card, display: wide ? "grid" : "block", gridTemplateColumns: wide ? "minmax(0, 1fr) minmax(0, 1.2fr)" : undefined, gap: 18 }}>
      <div>
        <p style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: PL.green, display: "flex", alignItems: "center", gap: 8 }}>
          <MapPin size={18} /> Onde ficamos
        </p>
        <p style={{ fontSize: 13.5, color: PL.text, marginTop: 8, lineHeight: 1.5 }}>{VENUE.address}</p>
        {!wide && <div style={{ marginTop: 12 }}>{mapa}</div>}
        {botoes}
      </div>
      {wide && mapa}
    </div>
  );
}

const eyebrow: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase", color: "#9A7B2C" };
const linkBtn: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 5, marginTop: 14, padding: 0, border: "none", background: "none", cursor: "pointer", fontFamily: sans, fontSize: 13, fontWeight: 700, color: PL.green };

/* ---- estilos ---- */
const card: React.CSSProperties = { background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 20, padding: 18, boxShadow: "0 1px 3px rgba(0,0,0,.04)" };
const fieldLbl: React.CSSProperties = { display: "block", fontSize: 13, fontWeight: 700, color: PL.text, marginBottom: 10 };
const inputBox: React.CSSProperties = { width: "100%", height: 48, borderRadius: 12, border: `1.5px solid ${PL.border}`, padding: "0 14px", fontSize: 15, fontFamily: sans, outline: "none", boxSizing: "border-box" };
function navBtn(enabled: boolean): React.CSSProperties {
  return { width: 38, height: 38, borderRadius: 11, border: `1px solid ${PL.border}`, background: enabled ? "#fff" : "#F5F5F3", color: enabled ? PL.green : PL.textLight, cursor: enabled ? "pointer" : "default", display: "grid", placeItems: "center" };
}
function dayCell(st: "past" | "busy" | "free", holiday: boolean, blackFriday = false): React.CSSProperties {
  const base: React.CSSProperties = { position: "relative", aspectRatio: "1", borderRadius: 11, border: "none", fontSize: 14, fontWeight: 600, fontFamily: sans, display: "grid", placeItems: "center", cursor: st === "free" ? "pointer" : "default" };
  if (st === "past") return { ...base, background: "transparent", color: "#D7D7D2", cursor: "default" };
  if (st === "busy") return { ...base, background: "#FBE9EC", color: "#B0424F", cursor: "not-allowed" };
  // Dia da Black Friday (seg–sex em promoção): dourado, para saltar aos olhos na agenda.
  if (blackFriday) return { ...base, background: "linear-gradient(180deg, #FBE9A6 0%, #F1CF5E 100%)", color: "#10261B", fontWeight: 800, boxShadow: "inset 0 0 0 1.5px #C9A84C" };
  return { ...base, background: `${PL.green}0D`, color: PL.green };
}
function chip(active: boolean): React.CSSProperties {
  return { padding: "11px 10px", borderRadius: 12, border: `1.5px solid ${active ? PL.green : PL.border}`, background: active ? PL.green : "#fff", color: active ? "#fff" : PL.text, fontWeight: 600, fontSize: 13, fontFamily: sans, cursor: "pointer", transition: "all .15s" };
}
const ghostBtn: React.CSSProperties = { height: 50, padding: "0 22px", borderRadius: 14, border: `1.5px solid ${PL.border}`, background: "#fff", color: PL.text, fontWeight: 700, fontSize: 14, fontFamily: sans, cursor: "pointer" };
function primaryBtn(enabled: boolean): React.CSSProperties {
  return { flex: 1, height: 50, borderRadius: 14, border: "none", background: enabled ? PL.green : "#C7CFC9", color: "#fff", fontWeight: 700, fontSize: 14.5, fontFamily: sans, cursor: enabled ? "pointer" : "default", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 };
}
