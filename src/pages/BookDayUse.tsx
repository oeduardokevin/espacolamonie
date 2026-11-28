import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { format, startOfMonth, endOfMonth, addMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Loader2, CalendarDays, Users, Clock, CheckCircle2, ArrowLeft, Droplets, ChevronLeft, ChevronRight, MapPin, Phone, Instagram } from "lucide-react";
import { captureUtmParams, getUtmForDb } from "@/lib/utmTracker";
import { motion, AnimatePresence } from "framer-motion";
import { formatDoc, docLabel, docDigits, DOC_MAX_LENGTH, DOC_PLACEHOLDER } from "@/lib/document";

const PHOTOS = [
  "/images/space/space-hero.jpg",
  "/images/space/space-garden-wide.jpg",
  "/images/space/space-lawn.jpg",
  "/images/space/space-pergola.jpg",
  "/images/space/space-palm.jpg",
];

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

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

async function callFn(action: string, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/public-booking`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Erro");
  return json;
}

function phoneMask(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

type Step = "date" | "time" | "form";

interface DUSettings {
  price: number;
  max_guests: number;
  allowed_weekdays: number[];
  time_slots: string[];
  included_items: string;
}

const BrandInput = ({ icon, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode }) => (
  <div className="relative">
    {icon && <div className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" style={{ color: PL.textLight }}>{icon}</div>}
    <Input
      {...props}
      className={`h-11 rounded-xl text-sm ${icon ? "pl-10" : ""}`}
      style={{ background: PL.bg, borderColor: PL.border, fontFamily: sans, color: PL.text }}
    />
  </div>
);

/**
 * Day use (piscina por dia) desligado em nov/2026. Para reabrir, troque para
 * true — e a mesma chave em supabase/functions/public-booking/index.ts.
 */
const DAY_USE_ENABLED = false;

export default function BookDayUse() {
  if (!DAY_USE_ENABLED) return <DayUseUnavailable />;
  return <BookDayUseForm />;
}

function DayUseUnavailable() {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#FAF8F4", fontFamily: "'Poppins', sans-serif" }}>
      <div style={{ maxWidth: 380, textAlign: "center", background: "#fff", borderRadius: 24, padding: "32px 24px", border: "1px solid rgba(31,77,58,0.12)", boxShadow: "0 8px 30px rgba(31,77,58,0.08)" }}>
        <img src="/images/logo-lamonie.png" alt="Espaço Lamoniê" style={{ width: 64, height: 64, objectFit: "contain", margin: "0 auto 16px" }} />
        <h1 style={{ fontSize: 20, fontWeight: 700, color: "#1F4D3A", marginBottom: 8 }}>Day use indisponível no momento</h1>
        <p style={{ fontSize: 14, color: "#6B7280", lineHeight: 1.55, marginBottom: 22 }}>
          No momento não estamos recebendo reservas de day use. Para eventos às sextas, fins de semana e feriados, veja as datas disponíveis.
        </p>
        <a href="/" style={{ display: "inline-block", background: "#1F4D3A", color: "#fff", fontWeight: 600, fontSize: 14, padding: "12px 22px", borderRadius: 14, textDecoration: "none" }}>
          Ver datas para eventos
        </a>
      </div>
    </div>
  );
}

function BookDayUseForm() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("date");
  const [settings, setSettings] = useState<DUSettings | null>(null);
  const [month, setMonth] = useState<Date>(new Date());
  const [busyDates, setBusyDates] = useState<Set<string>>(new Set());
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedTime, setSelectedTime] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [guests, setGuests] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [carouselIdx, setCarouselIdx] = useState(0);

  useEffect(() => {
    captureUtmParams();
    callFn("day-use-settings").then(r => setSettings(r.settings)).catch(() => {});
    try {
      const params = new URLSearchParams(window.location.search);
      const d = params.get("date");
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        const [y, m, day] = d.split("-").map(Number);
        const parsed = new Date(y, m - 1, day);
        if (!isNaN(parsed.getTime()) && parsed >= new Date(new Date().setHours(0, 0, 0, 0))) {
          setSelectedDate(parsed);
          setMonth(parsed);
          setStep("time");
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setCarouselIdx(i => (i + 1) % PHOTOS.length), 4500);
    return () => clearInterval(timer);
  }, []);

  const loadBusy = useCallback(async (m: Date) => {
    const start = format(startOfMonth(m), "yyyy-MM-dd");
    const end = format(endOfMonth(addMonths(m, 1)), "yyyy-MM-dd");
    try {
      const r = await callFn("day-use-busy-dates", { start_date: start, end_date: end });
      setBusyDates(new Set(r.busy_dates || []));
    } catch {}
  }, []);

  useEffect(() => { loadBusy(month); }, [month, loadBusy]);

  const isDayAvailable = (d: Date) => {
    if (!settings) return false;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (d < today) return false;
    if (!settings.allowed_weekdays.includes(d.getDay())) return false;
    const ds = format(d, "yyyy-MM-dd");
    if (busyDates.has(ds)) return false;
    return true;
  };

  const handleSubmit = async () => {
    if (!selectedDate || !selectedTime || !name.trim() || !phone.trim() || phone.replace(/\D/g, "").length < 10) {
      setError("Preencha todos os campos obrigatórios");
      return;
    }
    if (![11, 14].includes(docDigits(cpf).length)) {
      setError("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos)");
      return;
    }
    const g = Number(guests) || 0;
    if (g < 1 || g > settings!.max_guests) {
      setError(`Número de pessoas deve ser entre 1 e ${settings!.max_guests}`);
      return;
    }
    setSubmitting(true); setError(null);
    try {
      const utm = getUtmForDb();
      const r = await callFn("create-day-use", {
        clientName: name.trim(),
        clientPhone: phone.trim(),
        clientEmail: email.trim(),
        clientCpf: cpf.trim(),
        eventDate: format(selectedDate, "yyyy-MM-dd"),
        eventTime: selectedTime,
        guestCount: Number(guests) || 0,
        ...utm,
      });
      navigate(`/assinar/${r.slug}`);
    } catch (e: any) {
      setError(e.message || "Erro ao criar reserva");
      setSubmitting(false);
    }
  };

  const weekdayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

  return (
    <div className="min-h-screen" style={{ background: PL.bg, fontFamily: sans }}>
      {/* Green accent bar */}
      <div style={{ height: 3, background: `linear-gradient(90deg, ${PL.green}, ${PL.greenLight})` }} />

      {/* Full-width photo carousel hero */}
      <div className="relative h-[52vh] min-h-[280px] overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.img
            key={carouselIdx}
            src={PHOTOS[carouselIdx]}
            alt={`Espaço Lamoniê ${carouselIdx + 1}`}
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.65, ease: "easeInOut" }}
            className="absolute inset-0 w-full h-full object-cover"
          />
        </AnimatePresence>

        {/* Gradient overlay */}
        <div className="absolute inset-0" style={{ background: `linear-gradient(to bottom, rgba(31,77,58,0.18) 0%, rgba(31,77,58,0.60) 70%, ${PL.bg} 100%)` }} />

        {/* Sticky header overlay */}
        <div className="absolute top-0 left-0 right-0 z-10">
          <div style={{ background: `${PL.white}CC`, backdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}40` }}>
            <div className="max-w-lg mx-auto px-5 py-3 flex items-center gap-3">
              <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-9 w-9 rounded-xl object-contain p-1" style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: `0 2px 8px ${PL.green}22` }} />
              <div>
                <h1 className="text-sm font-bold" style={{ fontFamily: serif, color: PL.green }}>Espaço Lamoniê</h1>
                <p className="text-[10px] font-medium tracking-widest uppercase" style={{ color: PL.textLight }}>Day Use</p>
              </div>
            </div>
          </div>
        </div>

        {/* Carousel controls */}
        <button
          onClick={() => setCarouselIdx(i => (i - 1 + PHOTOS.length) % PHOTOS.length)}
          className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center z-10"
          style={{ background: "rgba(255,255,255,0.85)", color: PL.green }}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={() => setCarouselIdx(i => (i + 1) % PHOTOS.length)}
          className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center z-10"
          style={{ background: "rgba(255,255,255,0.85)", color: PL.green }}
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        {/* Dots */}
        <div className="absolute bottom-16 left-0 right-0 flex justify-center gap-1.5 z-10">
          {PHOTOS.map((_, i) => (
            <button key={i} onClick={() => setCarouselIdx(i)} className="transition-all rounded-full"
              style={{ width: i === carouselIdx ? 20 : 6, height: 6, background: i === carouselIdx ? PL.gold : "rgba(255,255,255,0.6)" }} />
          ))}
        </div>

        {/* Hero text */}
        <div className="absolute bottom-4 left-0 right-0 text-center px-4 z-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, type: "spring", stiffness: 300, damping: 28 }}
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-1"
              style={{ background: `${PL.gold}22`, color: PL.gold, border: `1px solid ${PL.gold}44` }}>
              <Droplets className="w-3 h-3" /> Day Use Premium
            </div>
            <h2 className="text-2xl font-bold text-white" style={{ fontFamily: serif, textShadow: "0 2px 8px rgba(0,0,0,0.3)" }}>
              Espaço Lamoniê
            </h2>
          </motion.div>
        </div>
      </div>

      {/* Loading state */}
      {!settings && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: PL.green }} />
        </div>
      )}

      {settings && (
        <div className="max-w-lg mx-auto px-4 py-6 space-y-5">
          {/* Pricing card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            className="rounded-3xl p-5"
            style={{ background: PL.white, border: `1px solid ${PL.border}`, boxShadow: `0 4px 20px ${PL.green}0A` }}
          >
            <div className="flex items-baseline justify-between mb-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: PL.textMuted }}>Valor</p>
                <p className="text-3xl font-bold" style={{ fontFamily: serif, color: PL.green }}>
                  R$ {settings.price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
                style={{ background: `${PL.green}0D`, color: PL.green, border: `1px solid ${PL.green}22` }}>
                <Users className="w-3.5 h-3.5" /> até {settings.max_guests} pessoas
              </div>
            </div>
            <div style={{ borderTop: `1px solid ${PL.border}`, paddingTop: 12 }}>
              <p className="text-[10px] font-semibold uppercase tracking-wider mb-2" style={{ color: PL.textMuted }}>Inclui</p>
              <ul className="space-y-1.5">
                {settings.included_items.split("\n").map((l, i) => l.trim() && (
                  <li key={i} className="flex gap-2.5 text-sm" style={{ color: PL.text }}>
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: PL.greenLight }} />
                    <span>{l.replace(/^-\s*/, "")}</span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>

          {/* Step cards */}
          <AnimatePresence mode="wait">
            {step === "date" && (
              <motion.div key="date" variants={stepVariants} initial="initial" animate="animate" exit="exit"
                className="rounded-3xl overflow-hidden"
                style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                <div className="px-5 pt-5 pb-3">
                  <div className="flex items-center gap-2 mb-1">
                    <CalendarDays className="w-5 h-5" style={{ color: PL.green }} />
                    <h2 className="font-bold text-base" style={{ fontFamily: serif, color: PL.text }}>Escolha a data</h2>
                  </div>
                  <p className="text-xs" style={{ color: PL.textMuted }}>
                    Day Use disponível {settings.allowed_weekdays.map(d => weekdayNames[d]).join(", ")}.
                  </p>
                </div>
                <div className="flex justify-center px-2 pb-4">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={(d) => { if (d && isDayAvailable(d)) { setSelectedDate(d); setStep("time"); } }}
                    month={month}
                    onMonthChange={setMonth}
                    locale={ptBR}
                    disabled={(d) => !isDayAvailable(d)}
                    modifiers={{ busy: (d) => busyDates.has(format(d, "yyyy-MM-dd")) }}
                    modifiersClassNames={{ busy: "line-through opacity-40" }}
                    className="rounded-md"
                  />
                </div>
              </motion.div>
            )}

            {step === "time" && selectedDate && (
              <motion.div key="time" variants={stepVariants} initial="initial" animate="animate" exit="exit"
                className="rounded-3xl overflow-hidden"
                style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                <div className="px-5 pt-5 pb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="w-5 h-5" style={{ color: PL.green }} />
                    <h2 className="font-bold text-base" style={{ fontFamily: serif, color: PL.text }}>Escolha o horário</h2>
                  </div>
                  <button
                    onClick={() => setStep("date")}
                    className="flex items-center gap-1 text-xs font-semibold"
                    style={{ color: PL.green }}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Trocar data
                  </button>
                </div>
                <div className="px-5 pb-3">
                  <p className="text-sm capitalize" style={{ color: PL.textMuted }}>
                    {format(selectedDate, "EEEE, dd 'de' MMMM", { locale: ptBR })}
                  </p>
                </div>
                <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {settings.time_slots.map(slot => (
                    <motion.button
                      key={slot}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => { setSelectedTime(slot); setStep("form"); }}
                      className="px-4 py-3 rounded-xl text-left transition-all"
                      style={{
                        border: `2px solid ${selectedTime === slot ? PL.green : PL.border}`,
                        background: selectedTime === slot ? `${PL.green}0D` : PL.white,
                      }}
                    >
                      <p className="font-semibold text-sm" style={{ color: PL.text }}>{slot}</p>
                      <p className="text-xs mt-0.5" style={{ color: PL.textMuted }}>12 horas de uso</p>
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            )}

            {step === "form" && selectedDate && selectedTime && (
              <motion.div key="form" variants={stepVariants} initial="initial" animate="animate" exit="exit"
                className="rounded-3xl overflow-hidden"
                style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                <div className="px-5 pt-5 pb-3 flex items-center justify-between">
                  <h2 className="font-bold text-base" style={{ fontFamily: serif, color: PL.text }}>Seus dados</h2>
                  <button
                    onClick={() => setStep("time")}
                    className="flex items-center gap-1 text-xs font-semibold"
                    style={{ color: PL.green }}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Trocar horário
                  </button>
                </div>

                <div className="mx-5 mb-4 rounded-xl px-4 py-3 space-y-1" style={{ background: `${PL.green}08`, border: `1px solid ${PL.green}18` }}>
                  <div className="text-sm" style={{ color: PL.text }}><strong>Data:</strong> {format(selectedDate, "dd/MM/yyyy")}</div>
                  <div className="text-sm" style={{ color: PL.text }}><strong>Horário:</strong> {selectedTime}</div>
                  <div className="text-sm font-semibold" style={{ color: PL.green }}>R$ {settings.price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                </div>

                <div className="px-5 pb-5 space-y-3.5">
                  <div>
                    <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Nome completo *</label>
                    <BrandInput value={name} onChange={e => setName(e.target.value)} placeholder="Seu nome" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>WhatsApp *</label>
                    <BrandInput value={phone} onChange={e => setPhone(phoneMask(e.target.value))} placeholder="(00) 00000-0000" inputMode="tel" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>E-mail</label>
                      <BrandInput value={email} onChange={e => setEmail(e.target.value)} type="email" placeholder="opcional" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>Pessoas *</label>
                      <BrandInput
                        value={guests}
                        onChange={e => {
                          const raw = e.target.value.replace(/\D/g, "");
                          if (!raw) return setGuests("");
                          const n = Math.min(Number(raw), settings!.max_guests);
                          setGuests(String(n));
                        }}
                        inputMode="numeric"
                        placeholder={`máx ${settings.max_guests}`}
                      />
                      <p className="text-[11px] mt-1" style={{ color: PL.textLight }}>Máx. {settings.max_guests} pessoas</p>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>{docLabel(cpf)} *</label>
                    <BrandInput value={cpf} onChange={e => setCpf(formatDoc(e.target.value))} placeholder={DOC_PLACEHOLDER} inputMode="numeric" maxLength={DOC_MAX_LENGTH} required className="tabular-nums h-11 rounded-xl text-sm" />
                  </div>

                  {error && (
                    <div className="rounded-xl px-4 py-2.5 text-sm font-medium" style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#DC2626" }}>{error}</div>
                  )}

                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="w-full h-12 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 mt-2"
                    style={{
                      background: `linear-gradient(135deg, ${PL.green}, ${PL.greenLight})`,
                      color: PL.white, border: "none",
                      cursor: submitting ? "not-allowed" : "pointer",
                      boxShadow: `0 4px 16px ${PL.green}30`,
                    }}
                  >
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Processando...</> : "Continuar para assinatura e pagamento"}
                  </motion.button>
                  <p className="text-xs text-center" style={{ color: PL.textMuted }}>
                    Em seguida você assinará o contrato e fará o pagamento integral via Pix ou cartão.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Brand footer */}
          <div className="pt-4 pb-2 text-center space-y-3">
            <div style={{ height: 1, background: PL.border }} />
            <div className="flex items-center justify-center gap-5 pt-1">
              <div className="flex items-center gap-1.5 text-xs" style={{ color: PL.textMuted }}>
                <MapPin className="w-3.5 h-3.5" style={{ color: PL.green }} /> Minas Gerais, BH
              </div>
              <div className="flex items-center gap-1.5 text-xs" style={{ color: PL.textMuted }}>
                <Phone className="w-3.5 h-3.5" style={{ color: PL.green }} /> (31) 99711-1502
              </div>
              <a href="https://instagram.com/espacolamonie" target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs" style={{ color: PL.textMuted, textDecoration: "none" }}>
                <Instagram className="w-3.5 h-3.5" style={{ color: PL.green }} /> @espacolamonie
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
