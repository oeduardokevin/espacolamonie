import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { captureUtmParams, getUtmForDb } from "@/lib/utmTracker";
import { pixel } from "@/lib/sitePixel";
import { format, startOfDay, isBefore } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CalendarDays, Clock, CheckCircle2, Users, Phone, User, Loader2, MapPin, Sparkles, ChevronRight, CalendarHeart, PartyPopper, Wrench } from "lucide-react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { motion, AnimatePresence } from "framer-motion";
import { track } from "@/lib/track";
import { VISIT_RULES, waLink, WHATSAPP_DISPLAY } from "@/lib/venueInfo";
import VisitFallbackCard from "@/components/VisitFallbackCard";
import TechnicalVisit from "@/pages/TechnicalVisit";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

const stepVariants = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0, transition: { type: "spring" as const, stiffness: 340, damping: 28 } },
  exit: { opacity: 0, x: -24, transition: { duration: 0.18 } },
};

const EVENT_TYPES_OPTIONS = [
  "Aniversário 15 anos", "Aniversário Adulto", "Aniversário Infantil", "Casamento",
  "Chá de bebê", "Chá de fraldas", "Chá de panela", "Chá de revelação",
  "Confraternização", "Recepção de casamento",
];

const EVENT_PREFILL_KEY = "lamonie:event-prefill";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

async function callBooking(action: string, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/public-booking`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Erro na requisição");
  return json;
}

function errorMessage(error: unknown, fallback = "Erro na requisição") {
  return error instanceof Error ? error.message : fallback;
}

function phoneMask(v: string): string {
  const digits = v.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits.length ? `(${digits}` : "";
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

interface Slot {
  time: string;
  available: boolean;
}

const STEPS = ["date", "time", "form"] as const;
const STEP_LABELS = ["Data", "Horário", "Dados"];

export default function BookVisit() {
  const navigate = useNavigate();
  const [step, setStep] = useState<"date" | "time" | "form" | "success">("date");
  // Duas modalidades no mesmo link: conhecer o espaço (padrão) e a visita
  // técnica de quem já fechou contrato. ?tipo=tecnica entra direto na segunda.
  const [modo, setModo] = useState<"visita" | "tecnica">(
    () => (new URLSearchParams(window.location.search).get("tipo") === "tecnica" ? "tecnica" : "visita"),
  );
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [interestDate, setInterestDate] = useState("");
  const [guestCount, setGuestCount] = useState("");
  const [notes, setNotes] = useState("");
  const [eventType, setEventType] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allowedDays, setAllowedDays] = useState<number[]>([VISIT_RULES.weekday]);
  const [busyEventDates, setBusyEventDates] = useState<Set<string>>(new Set());

  const [confirmData, setConfirmData] = useState<{ clientName: string; visitDate: string; visitTime: string; confirmationSlug?: string } | null>(null);

  // Capture UTM params on mount
  useEffect(() => { captureUtmParams(); }, []);

  // Pre-fill from sessionStorage (when arriving from /datas-eventos)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(EVENT_PREFILL_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.eventType) setEventType(data.eventType);
      if (data.guestCount) setGuestCount(String(data.guestCount));
      if (data.interestDate) setInterestDate(data.interestDate);
    } catch {
      /* sessionStorage pode estar indisponível em modo privado. */
    }
  }, []);

  // Fetch schedule settings on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/booking_schedule_settings?select=allowed_days&limit=1`, {
          headers: { apikey: SUPABASE_KEY },
        });
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0].allowed_days) {
          setAllowedDays(data[0].allowed_days);
        }
      } catch {
        /* Mantém o padrão local se a configuração remota falhar. */
      }
    })();
  }, []);

  // Datas com evento contratado — a visita pula para a próxima quarta livre.
  useEffect(() => {
    (async () => {
      try {
        const start = format(startOfDay(new Date()), "yyyy-MM-dd");
        const end = format(new Date(new Date().getFullYear(), new Date().getMonth() + 4, 0), "yyyy-MM-dd");
        const data = await callBooking("get-busy-event-dates", { start_date: start, end_date: end });
        setBusyEventDates(new Set<string>(data.busy_dates || []));
      } catch { /* silencioso */ }
    })();
  }, []);

  const isDateDisabled = useCallback((date: Date) => {
    const today = startOfDay(new Date());
    if (isBefore(date, today)) return true;
    const day = date.getDay();
    if (!allowedDays.includes(day)) return true;
    // Dia de visita com evento contratado fica indisponível.
    if (busyEventDates.has(format(date, "yyyy-MM-dd"))) return true;
    return false;
  }, [allowedDays, busyEventDates]);

  const fetchSlots = useCallback(async (date: Date) => {
    setLoadingSlots(true);
    setSlots([]);
    setSelectedTime(null);
    try {
      const dateStr = format(date, "yyyy-MM-dd");
      const data = await callBooking("get-available-slots", { date: dateStr });
      setSlots(data.slots || []);
    } catch (e: unknown) {
      setError(errorMessage(e));
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    if (selectedDate) {
      fetchSlots(selectedDate);
      setStep("time");
    }
  }, [selectedDate, fetchSlots]);

  const handleSubmit = async () => {
    if (!name.trim() || !phone.trim() || !selectedDate || !selectedTime) {
      setError("Preencha todos os campos obrigatórios");
      return;
    }
    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length < 10) {
      setError("Telefone inválido");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const utm = getUtmForDb();
      const data = await callBooking("book-visit", {
        clientName: name.trim(),
        clientPhone: phone.trim(),
        interestEventDate: interestDate || null,
        guestCount: guestCount ? parseInt(guestCount) : 0,
        visitDate: format(selectedDate!, "yyyy-MM-dd"),
        visitTime: selectedTime,
        notes: notes.trim(),
        eventTypeDesired: eventType || "",
        ...utm,
      });
      setConfirmData(data.visit);
      track("visit_book");
      // Meta Pixel: Schedule = visita agendada pelo site.
      pixel("Schedule", {
        content_name: "Visita agendada",
        content_category: eventType || "",
      });
      setStep("success");

      // Clear pre-fill data
      try { sessionStorage.removeItem(EVENT_PREFILL_KEY); } catch {
        /* Não bloqueia a confirmação se o navegador negar sessionStorage. */
      }

      // Auto-redirect to confirmation page if slug available
      if (data?.visit?.confirmationSlug) {
        setTimeout(() => {
          navigate(`/visita/${data.visit.confirmationSlug}`);
        }, 1500);
      }
    } catch (e: unknown) {
      const message = errorMessage(e);
      setError(message);
      if (message.includes("indisponível")) {
        fetchSlots(selectedDate!);
        setSelectedTime(null);
        setStep("time");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentStepIdx = STEPS.indexOf(step as (typeof STEPS)[number]);

  return (
    <div className="min-h-screen" style={{ background: PL.bg, fontFamily: sans }}>
      {/* Green accent bar */}
      <div style={{ height: 3, background: `linear-gradient(90deg, ${PL.green}, ${PL.greenLight})` }} />

      {/* Header */}
      <header style={{ background: `${PL.white}F0`, backdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}` }} className="sticky top-0 z-20">
        <div className="max-w-md mx-auto px-5 py-3.5 flex items-center gap-3.5">
          <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-10 w-10 rounded-2xl object-contain p-1" style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: `0 2px 8px ${PL.green}22` }} />
          <div>
            <h1 className="text-sm font-bold tracking-tight" style={{ fontFamily: serif, color: PL.green }}>Espaço Lamoniê</h1>
            <p className="text-[10px] font-medium tracking-widest uppercase" style={{ color: PL.textLight }}>
              {modo === "tecnica" ? "Visita técnica" : "Agende sua visita"}
            </p>
          </div>
        </div>
      </header>

      <div className="relative max-w-md mx-auto px-5 pt-6 pb-10 space-y-5">

        {modo === "tecnica" && <TechnicalVisit onVoltar={() => setModo("visita")} />}

        {/* Success */}
        {modo === "visita" && step === "success" && confirmData && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            className="space-y-5"
          >
            <div className="rounded-3xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}`, boxShadow: `0 8px 32px ${PL.green}12` }}>
              <div className="px-6 pt-8 pb-6 text-center" style={{ background: `linear-gradient(135deg, ${PL.green}08, ${PL.greenLight}14)` }}>
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 400, damping: 17, delay: 0.15 }}
                  className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
                  style={{ background: PL.white, boxShadow: `0 4px 16px ${PL.green}30` }}
                >
                  <CheckCircle2 className="w-8 h-8" style={{ color: PL.greenLight }} />
                </motion.div>
                <h2 className="text-xl font-bold" style={{ fontFamily: serif, color: PL.text }}>Visita confirmada!</h2>
                <p className="text-sm mt-1" style={{ color: PL.textMuted }}>Tudo certo, esperamos você</p>
              </div>
              <div className="px-6 py-5 space-y-3">
                {[
                  { icon: <User className="w-4 h-4" style={{ color: PL.green }} />, label: confirmData.clientName, bold: true },
                  { icon: <CalendarDays className="w-4 h-4" style={{ color: PL.green }} />, label: format(new Date(confirmData.visitDate + "T12:00:00"), "EEEE, dd 'de' MMMM", { locale: ptBR }) },
                  { icon: <Clock className="w-4 h-4" style={{ color: PL.green }} />, label: `${confirmData.visitTime}h` },
                ].map((row, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: `${PL.green}0D` }}>{row.icon}</div>
                    <span className={`text-sm ${row.bold ? "font-semibold" : ""} capitalize`} style={{ color: row.bold ? PL.text : PL.textMuted }}>{row.label}</span>
                  </div>
                ))}
              </div>
            </div>
            <a
              href={waLink("Olá! Vim pelo site do Espaço Lamoniê. 💚")}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl font-semibold text-sm"
              style={{ background: "#25D366", color: PL.white, textDecoration: "none" }}
            >
              Falar pelo WhatsApp
            </a>
            <div className="rounded-2xl px-5 py-4 text-center space-y-1.5" style={{ background: "#FFFBEB", border: "1px solid #FDE68A" }}>
              <p className="text-xs font-semibold" style={{ color: "#92400E" }}>Precisa remarcar ou cancelar?</p>
              <p className="text-[11px] leading-relaxed" style={{ color: "#B45309" }}>
                Entre em contato pelo WhatsApp:{" "}
                <a href={waLink("Olá! Preciso remarcar ou cancelar minha visita agendada.")} target="_blank" rel="noopener noreferrer" className="font-bold underline">{WHATSAPP_DISPLAY}</a>
              </p>
            </div>
          </motion.div>
        )}

        {modo === "visita" && step !== "success" && (
          <>
            {/* Hero banner */}
            <div className="rounded-3xl p-5 text-white relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)` }}>
              <div className="absolute -right-6 -top-6 w-28 h-28 rounded-full" style={{ background: "rgba(255,255,255,0.05)" }} />
              <div className="absolute -right-2 -bottom-8 w-20 h-20 rounded-full" style={{ background: "rgba(255,255,255,0.05)" }} />
              <div className="relative">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: "#A3D9BE" }}>
                  <Sparkles className="w-3.5 h-3.5" />
                  Agendamento online
                </div>
                <h2 className="text-lg font-bold leading-snug" style={{ fontFamily: serif }}>Conheça nosso espaço pessoalmente</h2>
                <p className="text-xs mt-1.5 leading-relaxed" style={{ color: "rgba(255,255,255,0.75)" }}>
                  Visitas às quartas-feiras, das 10h às 21h. Escolha o melhor horário para você.
                </p>
              </div>
            </div>

            {/* Quem já fechou contrato tem outro objetivo: medir o espaço, não
                conhecê-lo. Fica visível, mas fora do caminho de quem só quer visitar. */}
            <button
              onClick={() => setModo("tecnica")}
              className="w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left"
              style={{ background: "#FEF3C7", border: "1px solid #FCD34D", cursor: "pointer" }}
            >
              <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: PL.white }}>
                <Wrench className="w-[18px] h-[18px]" style={{ color: "#B45309" }} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold" style={{ color: "#78350F" }}>Já fechei contrato</span>
                <span className="block text-xs mt-0.5 leading-snug" style={{ color: "#B45309" }}>
                  Agendar visita técnica com decorador, buffet ou fotógrafo
                </span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" style={{ color: "#B45309" }} />
            </button>

            {/* Progress */}
            <div className="flex items-center gap-1 rounded-2xl p-2" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
              {STEPS.map((s, i) => (
                <div key={s} className="flex-1">
                  <button
                    onClick={() => {
                      if (i < currentStepIdx) {
                        if (i === 0) { setStep("date"); setSelectedDate(undefined); }
                        if (i === 1) setStep("time");
                      }
                    }}
                    className="w-full py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5"
                    style={{
                      background: step === s ? PL.green : currentStepIdx > i ? `${PL.green}12` : "transparent",
                      color: step === s ? PL.white : currentStepIdx > i ? PL.green : PL.textLight,
                      cursor: i < currentStepIdx ? "pointer" : "default",
                    }}
                  >
                    {currentStepIdx > i && <CheckCircle2 className="w-3 h-3" />}
                    {STEP_LABELS[i]}
                  </button>
                </div>
              ))}
            </div>

            <AnimatePresence mode="wait">
              {/* Step 1: Date */}
              {step === "date" && (
                <motion.div key="date" variants={stepVariants} initial="initial" animate="animate" exit="exit"
                  className="rounded-3xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                  <div className="px-5 pt-5 pb-2 text-center">
                    <h2 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Qual dia prefere visitar?</h2>
                    <p className="text-xs mt-0.5" style={{ color: PL.textMuted }}>
                      Recebemos visitas às {VISIT_RULES.weekdayLabelPlural}, {VISIT_RULES.hoursLabel}
                    </p>
                  </div>
                  <div className="flex justify-center px-2 pb-4">
                    <Calendar
                      mode="single"
                      selected={selectedDate}
                      onSelect={setSelectedDate}
                      disabled={isDateDisabled}
                      locale={ptBR}
                      className="p-3 pointer-events-auto"
                      fromDate={new Date()}
                    />
                  </div>
                  {/* Sem esta saída, quem não pode na quarta some do funil. */}
                  <div className="px-5 pb-5">
                    <VisitFallbackCard ctx={{ eventType, guests: guestCount ? Number(guestCount) : null, interestDate }} />
                  </div>
                </motion.div>
              )}

              {/* Step 2: Time */}
              {step === "time" && (
                <motion.div key="time" variants={stepVariants} initial="initial" animate="animate" exit="exit"
                  className="rounded-3xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                  <div className="px-5 pt-5 pb-3 text-center">
                    <h2 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Escolha o horário</h2>
                    {selectedDate && (
                      <p className="text-xs mt-0.5 capitalize" style={{ color: PL.textMuted }}>
                        {format(selectedDate, "EEEE, dd 'de' MMMM", { locale: ptBR })}
                      </p>
                    )}
                  </div>

                  <div className="px-5 pb-5">
                    {loadingSlots ? (
                      <div className="flex flex-col items-center justify-center py-10 gap-2">
                        <Loader2 className="w-6 h-6 animate-spin" style={{ color: PL.green }} />
                        <span className="text-xs" style={{ color: PL.textMuted }}>Verificando disponibilidade...</span>
                      </div>
                    ) : (
                      <>
                        {slots.length === 0 && (
                          <div className="space-y-3">
                            <p className="text-center text-sm py-6" style={{ color: PL.textMuted }}>
                              Não há horários livres nesta data.
                            </p>
                            <VisitFallbackCard compact ctx={{ eventType, guests: guestCount ? Number(guestCount) : null, interestDate }} />
                          </div>
                        )}
                        <div className="grid grid-cols-3 gap-2">
                          {slots.map(slot => (
                            <button
                              key={slot.time}
                              disabled={!slot.available}
                              onClick={() => setSelectedTime(slot.time)}
                              className="relative py-3 rounded-xl text-sm font-semibold transition-all border-2"
                              style={{
                                background: !slot.available ? "#F9FAFB" : selectedTime === slot.time ? PL.green : PL.white,
                                color: !slot.available ? PL.textLight : selectedTime === slot.time ? PL.white : PL.text,
                                borderColor: !slot.available ? "transparent" : selectedTime === slot.time ? PL.green : PL.border,
                                cursor: !slot.available ? "not-allowed" : "pointer",
                              }}
                            >
                              {slot.time}
                              {!slot.available && <span className="absolute inset-0 flex items-center justify-center"><span className="w-8 h-px bg-gray-300 rotate-[-20deg] block" /></span>}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-4 mt-3 px-1">
                          {[
                            { dot: { background: PL.white, border: `2px solid ${PL.border}` }, label: "Disponível" },
                            { dot: { background: "#E5E7EB" }, label: "Ocupado" },
                            { dot: { background: PL.green }, label: "Selecionado" },
                          ].map((item, i) => (
                            <div key={i} className="flex items-center gap-1.5 text-[10px]" style={{ color: PL.textMuted }}>
                              <span className="w-2.5 h-2.5 rounded-full inline-block" style={item.dot} /> {item.label}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex gap-2.5 px-5 pb-5">
                    <button
                      onClick={() => { setStep("date"); setSelectedDate(undefined); }}
                      className="flex-1 h-11 rounded-xl font-semibold text-sm transition-colors"
                      style={{ background: PL.white, border: `1px solid ${PL.border}`, color: PL.text }}
                    >
                      Voltar
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      onClick={() => selectedTime && setStep("form")}
                      disabled={!selectedTime}
                      className="flex-1 h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-1"
                      style={{
                        background: selectedTime ? `linear-gradient(135deg, ${PL.green}, ${PL.greenLight})` : "#E5E7EB",
                        color: selectedTime ? PL.white : PL.textLight,
                        border: "none",
                        cursor: selectedTime ? "pointer" : "not-allowed",
                      }}
                    >
                      Continuar <ChevronRight className="w-4 h-4" />
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* Step 3: Form */}
              {step === "form" && (
                <motion.div key="form" variants={stepVariants} initial="initial" animate="animate" exit="exit"
                  className="rounded-3xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                  <div className="mx-5 mt-5 mb-4 flex items-center gap-3 rounded-xl px-4 py-2.5" style={{ background: `${PL.green}0D`, border: `1px solid ${PL.green}22` }}>
                    <CalendarHeart className="w-5 h-5 shrink-0" style={{ color: PL.green }} />
                    <div className="text-xs">
                      <span className="font-semibold capitalize" style={{ color: PL.text }}>
                        {selectedDate && format(selectedDate, "EEEE, dd/MM", { locale: ptBR })}
                      </span>
                      <span className="mx-1.5" style={{ color: PL.textLight }}>•</span>
                      <span className="font-semibold" style={{ color: PL.green }}>{selectedTime}h</span>
                    </div>
                  </div>

                  {error && (
                    <div className="mx-5 mb-4 rounded-xl px-4 py-2.5 text-sm font-medium" style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#DC2626" }}>{error}</div>
                  )}

                  <div className="px-5 pb-5 space-y-3.5">
                    <div>
                      <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Nome completo *</label>
                      <div className="relative">
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: PL.textLight }} />
                        <Input id="name" value={name} onChange={e => setName(e.target.value)} placeholder="Seu nome completo" className="pl-10 h-11 rounded-xl" style={{ background: `${PL.bg}`, borderColor: PL.border }} />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Telefone *</label>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: PL.textLight }} />
                        <Input id="phone" value={phone} onChange={e => setPhone(phoneMask(e.target.value))} placeholder="(00) 00000-0000" className="pl-10 h-11 rounded-xl" style={{ background: PL.bg, borderColor: PL.border }} />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <div className="min-w-0 overflow-hidden">
                        <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Data do evento</label>
                        <div className="relative">
                          <CalendarDays className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{ color: PL.textLight }} />
                          <Input id="interestDate" type="date" value={interestDate} onChange={e => setInterestDate(e.target.value)} className="pl-10 h-11 rounded-xl text-sm w-full box-border" style={{ background: PL.bg, borderColor: PL.border }} />
                        </div>
                      </div>
                      <div className="min-w-0 overflow-hidden">
                        <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Nº de pessoas</label>
                        <div className="relative">
                          <Users className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none z-10" style={{ color: PL.textLight }} />
                          <Input id="guests" type="number" min="1" value={guestCount} onChange={e => setGuestCount(e.target.value)} placeholder="Ex: 100" className="pl-10 h-11 rounded-xl w-full box-border" style={{ background: PL.bg, borderColor: PL.border }} />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Tipo de evento</label>
                      <Select value={eventType} onValueChange={setEventType}>
                        <SelectTrigger className="h-11 rounded-xl" style={{ background: PL.bg, borderColor: PL.border }}>
                          <div className="flex items-center gap-2">
                            <PartyPopper className="w-4 h-4" style={{ color: PL.textLight }} />
                            <SelectValue placeholder="Selecione o tipo de evento" />
                          </div>
                        </SelectTrigger>
                        <SelectContent>
                          {EVENT_TYPES_OPTIONS.map((t) => (
                            <SelectItem key={t} value={t}>{t}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Observações</label>
                      <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Preferências, detalhes..." className="rounded-xl resize-none" rows={2} style={{ background: PL.bg, borderColor: PL.border }} />
                    </div>
                  </div>

                  <div className="flex gap-2.5 px-5 pb-5">
                    <button
                      onClick={() => setStep("time")}
                      className="flex-1 h-12 rounded-xl font-semibold text-sm"
                      style={{ background: PL.white, border: `1px solid ${PL.border}`, color: PL.text }}
                    >
                      Voltar
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      onClick={handleSubmit}
                      disabled={submitting}
                      className="flex-1 h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
                      style={{ background: `linear-gradient(135deg, ${PL.green}, ${PL.greenLight})`, color: PL.white, border: "none", cursor: submitting ? "not-allowed" : "pointer" }}
                    >
                      {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Agendando...</> : "Confirmar agendamento"}
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Trust indicators */}
            <div className="flex items-center justify-center gap-4 pt-1 pb-4">
              {[
                { icon: <MapPin className="w-3 h-3" />, label: "Presencial" },
                { icon: <Clock className="w-3 h-3" />, label: "~1 hora" },
                { icon: <CheckCircle2 className="w-3 h-3" />, label: "Gratuito" },
              ].map((item, i) => (
                <>
                  {i > 0 && <div key={`sep-${i}`} className="w-px h-3" style={{ background: PL.border }} />}
                  <div key={i} className="flex items-center gap-1.5 text-[10px]" style={{ color: PL.textMuted }}>
                    {item.icon} {item.label}
                  </div>
                </>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
