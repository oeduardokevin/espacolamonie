import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check, ChevronLeft, ArrowRight, Loader2, FileText,
  AlertCircle, User, Phone, Clock, MapPin, Lock, CalendarHeart,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { EVENT_TIMES } from "@/lib/venueInfo";
import { money } from "@/lib/venuePricing";
import { getUtmForDb } from "@/lib/utmTracker";
import { track, trackField, trackFieldError, sessionId } from "@/lib/track";
import { pixel, novoEventId, matchCookies } from "@/lib/sitePixel";
import { formatDoc, docLabel, docDigits, DOC_MAX_LENGTH, DOC_PLACEHOLDER } from "@/lib/document";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3", cream: "#F5EFDF",
  danger: "#B42318",
};
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const fade = {
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 320, damping: 30 } },
  exit: { opacity: 0, y: -14, transition: { duration: 0.18 } },
};

function phoneMask(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
function cepMask(v: string) {
  return v.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
}

interface ReserveData {
  eventType: string; guests: number; date: string;
  price: number;            // total da reserva (já com o gás, se incluído)
  deposit: number; depositPercent?: number;
  basePrice?: number;       // valor da data sem o gás
  gasFee?: number;          // gás do fogão industrial incluído na reserva (0 = não)
}

// As regras do espaço ficam só no contrato (tela de assinatura), onde a
// pessoa já marca cada uma. Aqui a reserva começa direto nos dados.
type Step = "dados" | "local";
const STEP_ORDER: Step[] = ["dados", "local"];

interface FormState {
  name: string; cpf: string; phone: string; email: string;
  zip: string; street: string; number: string; complement: string;
  neighborhood: string; city: string; state: string; eventTime: string;
}
const EMPTY: FormState = {
  name: "", cpf: "", phone: "", email: "",
  zip: "", street: "", number: "", complement: "",
  neighborhood: "", city: "", state: "", eventTime: "",
};

const DRAFT_KEY = "lamonie:reserve-draft";

/**
 * Valida um passo e devolve o erro de cada campo.
 *
 * Antes o botão de enviar ficava cinza até os treze campos e dois arquivos
 * estarem certos, sem dizer qual faltava — a pessoa travava sem saber por quê.
 * Agora o botão está sempre ativo: ao tocar, o primeiro campo com problema
 * recebe foco e uma mensagem específica.
 */
function validate(step: Step, f: FormState): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === "dados") {
    const nome = f.name.trim();
    if (!nome) e.name = "Precisamos do seu nome para o contrato.";
    else if (!/\s/.test(nome)) e.name = "Digite o nome completo (nome e sobrenome).";
    const doc = docDigits(f.cpf).length;
    if (!doc) e.cpf = "O contrato precisa do seu CPF ou CNPJ.";
    else if (doc !== 11 && doc !== 14) e.cpf = "CPF tem 11 dígitos e CNPJ tem 14.";
    if (f.phone.replace(/\D/g, "").length < 10) e.phone = "Informe o WhatsApp com DDD.";
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) {
      e.email = "Confira o e-mail — parece incompleto.";
    }
  }
  if (step === "local") {
    if (!f.eventTime) e.eventTime = "Escolha o horário do seu evento.";
    if (f.zip.replace(/\D/g, "").length !== 8) e.zip = "O CEP tem 8 dígitos.";
    if (!f.street.trim()) e.street = "Informe a rua.";
    if (!f.number.trim()) e.number = "Informe o número.";
    if (!f.neighborhood.trim()) e.neighborhood = "Informe o bairro.";
    if (!f.city.trim()) e.city = "Informe a cidade.";
    if (f.state.trim().length !== 2) e.state = "UF com 2 letras.";
  }
  return e;
}

export default function Reservar() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("dados");
  const [reserve, setReserve] = useState<ReserveData | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cepLoading, setCepLoading] = useState(false);
  const [cepDone, setCepDone] = useState(false);
  const [cepFailed, setCepFailed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const lastCep = useRef("");
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});

  const [f, setF] = useState<FormState>(EMPTY);
  const set = useCallback((k: keyof FormState, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    // Some o erro assim que a pessoa corrige, sem esperar outro envio.
    setErrors((p) => (p[k] ? { ...p, [k]: "" } : p));
  }, []);

  // Retoma a data escolhida e um rascunho anterior (recarregar não perde nada).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("lamonie:reserve");
      if (raw) {
        setReserve(JSON.parse(raw));
        // Sem a tela de regras, a reserva já abre nos dados: mantém o evento
        // do funil que o painel de Métricas usa.
        track("reserve_step_dados");
      }
    } catch { /* noop */ }
    try {
      const draft = sessionStorage.getItem(DRAFT_KEY);
      if (draft) setF((p) => ({ ...p, ...JSON.parse(draft) }));
    } catch { /* noop */ }
  }, []);

  useEffect(() => {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(f)); } catch { /* noop */ }
  }, [f]);

  // Endereço pelo CEP (ViaCEP).
  async function onCepChange(v: string) {
    const masked = cepMask(v);
    set("zip", masked);
    const digits = masked.replace(/\D/g, "");
    if (digits.length !== 8 || digits === lastCep.current) return;
    lastCep.current = digits;
    setCepLoading(true); setCepDone(false); setCepFailed(false);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await res.json();
      if (data.erro) {
        // CEP inexistente: o resto continua editável à mão.
        setCepFailed(true);
      } else {
        setF((p) => ({
          ...p,
          street: data.logradouro || p.street,
          neighborhood: data.bairro || p.neighborhood,
          city: data.localidade || p.city,
          state: (data.uf || p.state).toUpperCase(),
        }));
        setErrors((p) => ({ ...p, street: "", neighborhood: "", city: "", state: "", zip: "" }));
        setCepDone(true);
      }
    } catch {
      // O ViaCEP é de terceiros e cai de vez em quando. Falhar em silêncio
      // deixava a pessoa olhando campos vazios sem saber o que fazer.
      setCepFailed(true);
    } finally { setCepLoading(false); }
  }

  const fmtDate = useMemo(() => {
    if (!reserve?.date) return "";
    const [y, m, d] = reserve.date.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const wd = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"][dt.getDay()];
    const mn = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][m - 1];
    return `${wd}, ${d} de ${mn} de ${y}`;
  }, [reserve]);

  /** Leva a pessoa até o primeiro campo com problema, em vez de só travar. */
  function focusFirstError(errs: Record<string, string>) {
    const first = Object.keys(errs).find((k) => errs[k]);
    if (!first) return;
    const el = fieldRefs.current[first];
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => (el as HTMLInputElement | null)?.focus?.({ preventScroll: true }), 320);
  }

  function goNext() {
    const errs = validate("dados", f);
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      Object.keys(errs).filter((k) => errs[k]).forEach(trackFieldError);
      focusFirstError(errs); return;
    }
    track("reserve_step_local");
    setStep("local");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit() {
    if (!reserve || submitting) return;
    const errs = validate("local", f);
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      Object.keys(errs).filter((k) => errs[k]).forEach(trackFieldError);
      focusFirstError(errs); return;
    }

    setSubmitting(true); setError(null);
    // Mesmo eventId no navegador e na Conversions API: o Meta conta um evento
    // só, mas recebe o que o navegador bloqueado não consegue mandar.
    const fbEventId = novoEventId();
    const { fbp, fbc } = matchCookies();
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/public-reserve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
        body: JSON.stringify({
          clientName: f.name.trim(), clientCpf: f.cpf, clientPhone: f.phone, clientEmail: f.email.trim(),
          addressStreet: f.street, addressNumber: f.number, addressComplement: f.complement,
          addressNeighborhood: f.neighborhood, addressCity: f.city, addressState: f.state, addressZip: f.zip,
          eventType: reserve.eventType, eventDate: reserve.date, eventTime: f.eventTime,
          guestCount: reserve.guests, totalValue: reserve.price, depositPercent: reserve.depositPercent ?? 50,
          gasFee: reserve.gasFee || 0,
          sessionId: sessionId(),
          fbEventId, fbp, fbc, fbSourceUrl: window.location.href,
          ...getUtmForDb(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Não foi possível concluir a reserva.");
      track("reserve_submit");
      // Meta Pixel: SubmitApplication = reserva concluída, contrato gerado.
      pixel("SubmitApplication", {
        content_name: `${reserve.eventType} · ${reserve.date}`,
        content_category: reserve.eventType,
        value: reserve.deposit,
        currency: "BRL",
      }, fbEventId);
      try {
        sessionStorage.removeItem("lamonie:reserve");
        sessionStorage.removeItem(DRAFT_KEY);
      } catch { /* noop */ }
      navigate(`/assinar/${data.slug}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao reservar. Tente novamente.");
    } finally { setSubmitting(false); }
  }

  if (!reserve) {
    return (
      <Shell subtitle="Reserva">
        <div className="rounded-3xl px-6 py-10 text-center" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
          <AlertCircle size={34} color={PL.gold} className="mx-auto mb-3" />
          <p className="text-sm mb-5" style={{ color: PL.text }}>Não encontramos os dados da sua data. Comece a reserva pela página inicial.</p>
          <button onClick={() => navigate("/")} className="w-full h-12 rounded-2xl font-semibold text-sm text-white" style={{ background: PL.green }}>Voltar ao início</button>
        </div>
      </Shell>
    );
  }

  const stepIdx = STEP_ORDER.indexOf(step);

  return (
    <Shell subtitle="Reserva de data">
      {/* Resumo da escolha — sempre visível, para não haver dúvida do que se reserva. */}
      <div className="rounded-3xl overflow-hidden p-5 text-white" style={{ background: `linear-gradient(135deg, ${PL.green} 0%, #17402F 100%)` }}>
        <p className="text-xs" style={{ color: "#CFE3D7" }}>Reserva</p>
        <p className="text-lg font-bold" style={{ fontFamily: serif }}>{reserve.eventType}</p>
        <p className="text-[13px] mt-0.5" style={{ color: "#CFE3D7" }}>{fmtDate} · {reserve.guests} convidados</p>
        <div className="flex gap-5 mt-3 pt-3" style={{ borderTop: "1px solid rgba(255,255,255,.15)" }}>
          <div><p className="text-[11px]" style={{ color: "#CFE3D7" }}>Total</p><p className="font-bold">{money(reserve.price)}</p></div>
          <div><p className="text-[11px]" style={{ color: "#CFE3D7" }}>{(reserve.depositPercent ?? 50) >= 100 ? "Sinal (valor total)" : `Sinal (${reserve.depositPercent ?? 50}%)`}</p><p className="font-bold" style={{ color: PL.gold }}>{money(reserve.deposit)}</p></div>
        </div>
        {(reserve.gasFee || 0) > 0 && (
          <p className="text-[12px] mt-2" style={{ color: "#CFE3D7" }}>Inclui o gás do fogão industrial ({money(reserve.gasFee!)}).</p>
        )}
        {/* O Clarity mostrou quem abre esta tela e sai sem tocar em nenhum campo:
            deixa claro que reservar não cobra nada agora. */}
        <p className="text-[12px] mt-2.5 flex items-center gap-1.5" style={{ color: "#E6EFE9" }}>
          <Lock size={12} /> Nada é cobrado agora. A data fica segurada por 24h para você assinar.
        </p>
      </div>

      <Progress index={stepIdx} />

      <AnimatePresence mode="wait">
        {/* -------------------------------------------------------- 1. DADOS */}
        {step === "dados" && (
          <motion.section key="dados" {...fade} className="space-y-5">
            <div className="text-center">
              <h1 className="text-2xl font-bold" style={{ fontFamily: serif, color: PL.green }}>Quem vai assinar</h1>
              <p className="text-[13px] mt-1" style={{ color: PL.textMuted }}>Quatro campos. Sem envio de documentos.</p>
            </div>

            <div className="rounded-3xl p-5 space-y-4" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
              <Field id="r-name" label="Nome completo" error={errors.name}>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: PL.textLight }} />
                  <Input
                    onFocus={() => trackField("name")} id="r-name" aria-invalid={!!errors.name} aria-describedby={errors.name ? "r-name-error" : undefined}
                    ref={(el) => { fieldRefs.current.name = el; }}
                    value={f.name} onChange={(e) => set("name", e.target.value)}
                    placeholder="Nome e sobrenome" autoComplete="name"
                    className="pl-10 h-12 rounded-xl" style={inputStyle(!!errors.name)}
                  />
                </div>
              </Field>

              <Field id="r-cpf" label={docLabel(f.cpf)} error={errors.cpf} hint="Aparece no contrato — o mesmo que você usa para assinar.">
                <Input
                  onFocus={() => trackField("cpf")} id="r-cpf" aria-invalid={!!errors.cpf} aria-describedby={errors.cpf ? "r-cpf-error" : undefined}
                    ref={(el) => { fieldRefs.current.cpf = el; }}
                  value={f.cpf} onChange={(e) => set("cpf", formatDoc(e.target.value))}
                  placeholder={DOC_PLACEHOLDER} inputMode="numeric" maxLength={DOC_MAX_LENGTH}
                  className="h-12 rounded-xl" style={inputStyle(!!errors.cpf)}
                />
              </Field>

              <Field id="r-phone" label="WhatsApp" error={errors.phone}>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: PL.textLight }} />
                  <Input
                    onFocus={() => trackField("phone")} id="r-phone" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "r-phone-error" : undefined}
                    ref={(el) => { fieldRefs.current.phone = el; }}
                    value={f.phone} onChange={(e) => set("phone", phoneMask(e.target.value))}
                    placeholder="(31) 90000-0000" inputMode="tel" autoComplete="tel"
                    className="pl-10 h-12 rounded-xl" style={inputStyle(!!errors.phone)}
                  />
                </div>
              </Field>

              <Field id="r-email" label="E-mail" optional error={errors.email}>
                <Input
                  onFocus={() => trackField("email")} id="r-email" aria-invalid={!!errors.email} aria-describedby={errors.email ? "r-email-error" : undefined}
                    ref={(el) => { fieldRefs.current.email = el; }}
                  value={f.email} onChange={(e) => set("email", e.target.value)}
                  placeholder="voce@email.com" inputMode="email" autoComplete="email"
                  className="h-12 rounded-xl" style={inputStyle(!!errors.email)}
                />
              </Field>
            </div>

            {/* Substitui a antiga seção de upload: explica por que não pedimos documentos. */}
            <div className="rounded-2xl p-4 flex gap-3" style={{ background: PL.cream }}>
              <Lock size={17} style={{ color: "#5C4B1E", flexShrink: 0, marginTop: 1 }} />
              <p className="text-[12.5px] leading-relaxed" style={{ color: "#5C4B1E" }}>
                Não pedimos foto de documento nem comprovante de endereço. Seus dados são
                usados só para emitir o contrato.
              </p>
            </div>

            <div className="flex gap-2.5">
              <button onClick={() => navigate("/")} aria-label="Voltar ao início" className="h-12 px-4 rounded-2xl inline-flex items-center" style={{ border: `1.5px solid ${PL.border}`, background: "#fff", color: PL.text }}><ChevronLeft size={16} /></button>
              <button onClick={goNext} className="flex-1 h-12 rounded-2xl font-bold text-sm text-white inline-flex items-center justify-center gap-2" style={{ background: PL.green }}>
                Continuar <ArrowRight size={16} />
              </button>
            </div>
          </motion.section>
        )}

        {/* ------------------------------------------- 2. HORÁRIO + ENDEREÇO */}
        {step === "local" && (
          <motion.section key="local" {...fade} className="space-y-5">
            <div className="text-center">
              <h1 className="text-2xl font-bold" style={{ fontFamily: serif, color: PL.green }}>Horário e endereço</h1>
              <p className="text-[13px] mt-1" style={{ color: PL.textMuted }}>Último passo antes do contrato.</p>
            </div>

            <div>
              <p className="text-base font-bold mb-2.5 px-1 flex items-center gap-2" style={{ fontFamily: serif, color: PL.green }}>
                <Clock size={16} /> Horário do evento
              </p>
              <div ref={(el) => { fieldRefs.current.eventTime = el; }} className="rounded-3xl p-4" style={{ background: PL.white, border: `1.5px solid ${errors.eventTime ? PL.danger : PL.border}` }}>
                <p className="text-xs mb-2.5" style={{ color: PL.textMuted }}>Escolha a faixa de 12 horas do seu evento:</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {EVENT_TIMES.map((t) => {
                    const active = f.eventTime === t.value;
                    return (
                      <button key={t.value} type="button" onClick={() => set("eventTime", t.value)}
                        className="h-12 rounded-xl text-sm font-semibold inline-flex items-center justify-center transition"
                        style={{ border: `1.5px solid ${active ? PL.green : PL.border}`, background: active ? PL.green : PL.bg, color: active ? "#fff" : PL.text }}>
                        {t.label}
                      </button>
                    );
                  })}
                </div>
                {errors.eventTime && <ErrorText>{errors.eventTime}</ErrorText>}
              </div>
            </div>

            <div>
              <p className="text-base font-bold mb-2.5 px-1 flex items-center gap-2" style={{ fontFamily: serif, color: PL.green }}>
                <MapPin size={16} /> Seu endereço
              </p>
              <div className="rounded-3xl p-5 space-y-4" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                <Field
                  id="r-zip" label="CEP" error={errors.zip}
                  hint={
                    cepFailed ? "Não conseguimos buscar este CEP agora — pode preencher o endereço à mão abaixo."
                      : cepDone ? "Endereço preenchido pelo CEP — confira abaixo."
                      : "Digite o CEP e preenchemos o resto."
                  }
                >
                  <div className="relative">
                    <Input
                      onFocus={() => trackField("zip")} id="r-zip" aria-invalid={!!errors.zip} aria-describedby={errors.zip ? "r-zip-error" : undefined}
                    ref={(el) => { fieldRefs.current.zip = el; }}
                      value={f.zip} onChange={(e) => onCepChange(e.target.value)}
                      placeholder="00000-000" inputMode="numeric" autoComplete="postal-code"
                      className="h-12 rounded-xl pr-10" style={inputStyle(!!errors.zip)}
                    />
                    {cepLoading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin" style={{ color: PL.green }} />}
                    {!cepLoading && cepDone && <Check className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: PL.greenLight }} />}
                  </div>
                </Field>

                <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 92px" }}>
                  <Field id="r-street" label="Rua" error={errors.street}>
                    <Input onFocus={() => trackField("street")} id="r-street" aria-invalid={!!errors.street} aria-describedby={errors.street ? "r-street-error" : undefined}
                    ref={(el) => { fieldRefs.current.street = el; }} value={f.street} onChange={(e) => set("street", e.target.value)} autoComplete="address-line1" className="h-12 rounded-xl" style={inputStyle(!!errors.street)} />
                  </Field>
                  <Field id="r-number" label="Número" error={errors.number}>
                    <Input onFocus={() => trackField("number")} id="r-number" aria-invalid={!!errors.number} aria-describedby={errors.number ? "r-number-error" : undefined}
                    ref={(el) => { fieldRefs.current.number = el; }} value={f.number} onChange={(e) => set("number", e.target.value)} inputMode="numeric" className="h-12 rounded-xl" style={inputStyle(!!errors.number)} />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field id="r-complement" label="Complemento">
                    <Input id="r-complement" onFocus={() => trackField("complement")} value={f.complement} onChange={(e) => set("complement", e.target.value)} placeholder="Opcional" className="h-12 rounded-xl" style={inputStyle(false)} />
                  </Field>
                  <Field id="r-neighborhood" label="Bairro" error={errors.neighborhood}>
                    <Input onFocus={() => trackField("neighborhood")} id="r-neighborhood" aria-invalid={!!errors.neighborhood} aria-describedby={errors.neighborhood ? "r-neighborhood-error" : undefined}
                    ref={(el) => { fieldRefs.current.neighborhood = el; }} value={f.neighborhood} onChange={(e) => set("neighborhood", e.target.value)} className="h-12 rounded-xl" style={inputStyle(!!errors.neighborhood)} />
                  </Field>
                </div>

                <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 72px" }}>
                  <Field id="r-city" label="Cidade" error={errors.city}>
                    <Input onFocus={() => trackField("city")} id="r-city" aria-invalid={!!errors.city} aria-describedby={errors.city ? "r-city-error" : undefined}
                    ref={(el) => { fieldRefs.current.city = el; }} value={f.city} onChange={(e) => set("city", e.target.value)} className="h-12 rounded-xl" style={inputStyle(!!errors.city)} />
                  </Field>
                  <Field id="r-state" label="UF" error={errors.state}>
                    <Input onFocus={() => trackField("state")} id="r-state" aria-invalid={!!errors.state} aria-describedby={errors.state ? "r-state-error" : undefined}
                    ref={(el) => { fieldRefs.current.state = el; }} value={f.state} maxLength={2} onChange={(e) => set("state", e.target.value.toUpperCase())} className="h-12 rounded-xl text-center" style={inputStyle(!!errors.state)} />
                  </Field>
                </div>
              </div>
            </div>

            {/* Conferência final antes de gerar o contrato. */}
            <div className="rounded-2xl p-4" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
              <p className="text-xs font-bold mb-2" style={{ color: PL.green }}>Confira antes de gerar</p>
              <dl className="space-y-1.5 text-[12.5px]">
                <Row label="Nome" value={f.name.trim() || "—"} />
                <Row label={docLabel(f.cpf)} value={f.cpf || "—"} />
                <Row label="Data" value={fmtDate} />
                <Row label="Horário" value={f.eventTime || "—"} />
                <Row label="Sinal" value={money(reserve.deposit)} strong />
              </dl>
            </div>

            {error && (
              <p role="alert" className="text-center text-sm rounded-xl px-4 py-3" style={{ color: PL.danger, background: "#FEF2F2", border: "1px solid #FECACA" }}>
                {error}
              </p>
            )}

            <div className="flex gap-2.5">
              <button onClick={() => setStep("dados")} disabled={submitting} className="h-12 px-4 rounded-2xl inline-flex items-center" style={{ border: `1.5px solid ${PL.border}`, background: "#fff", color: PL.text }}><ChevronLeft size={16} /></button>
              <button onClick={submit} disabled={submitting} className="flex-1 h-12 rounded-2xl font-bold text-sm text-white inline-flex items-center justify-center gap-2" style={{ background: submitting ? "#C7CFC9" : PL.green }}>
                {submitting ? <><Loader2 size={18} className="animate-spin" /> Gerando…</> : <><FileText size={17} /> Gerar meu contrato</>}
              </button>
            </div>

            <p className="text-center text-[11.5px] leading-snug flex items-center justify-center gap-1.5" style={{ color: PL.textLight }}>
              <CalendarHeart size={13} /> Sua data fica segura por 24h para você assinar com calma.
            </p>
          </motion.section>
        )}
      </AnimatePresence>
    </Shell>
  );
}

/* ------------------------------------------------------------ auxiliares */

function inputStyle(hasError: boolean): React.CSSProperties {
  return { background: PL.bg, borderColor: hasError ? PL.danger : PL.border, borderWidth: hasError ? 1.5 : 1 };
}

function ErrorText({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <p role="alert" id={id} className="text-[11.5px] mt-1.5 flex items-start gap-1.5" style={{ color: PL.danger }}>
      <AlertCircle size={12} style={{ flexShrink: 0, marginTop: 1 }} /> {children}
    </p>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt style={{ color: PL.textMuted }}>{label}</dt>
      <dd className="text-right truncate" style={{ color: strong ? PL.green : PL.text, fontWeight: strong ? 700 : 500 }}>{value}</dd>
    </div>
  );
}

function Progress({ index }: { index: number }) {
  const labels = ["Seus dados", "Endereço"];
  return (
    <div className="flex items-center gap-2" aria-label={`Passo ${index + 1} de ${labels.length}`}>
      {labels.map((l, i) => (
        <div key={l} className="flex-1">
          <div style={{ height: 4, borderRadius: 9, background: i <= index ? PL.green : `${PL.green}1F`, transition: "background .3s" }} />
          <p className="text-[10.5px] mt-1.5" style={{ color: i <= index ? PL.green : PL.textLight, fontWeight: i === index ? 700 : 500 }}>{l}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * Rotulo + campo + erro/dica.
 *
 * O `htmlFor` liga o rotulo ao campo: alem de exigencia de acessibilidade,
 * faz o toque no texto do rotulo focar o campo — o alvo fica bem maior no
 * celular, onde esta quase todo o trafego.
 */
function Field({ id, label, children, error, hint, optional }: {
  id?: string; label: string; children: React.ReactNode;
  error?: string; hint?: string; optional?: boolean;
}) {
  const errorId = id ? `${id}-error` : undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-xs font-semibold block mb-1.5" style={{ color: PL.textMuted }}>
        {label}
        {optional && <span style={{ color: PL.textLight, fontWeight: 500 }}> (opcional)</span>}
      </label>
      {children}
      {error ? <ErrorText id={errorId}>{error}</ErrorText>
        : hint ? <p className="text-[11px] mt-1.5" style={{ color: PL.textLight }}>{hint}</p> : null}
    </div>
  );
}

function Shell({ children, subtitle }: { children: React.ReactNode; subtitle: string }) {
  return (
    <div className="min-h-screen" style={{ background: PL.bg, fontFamily: sans, overflowX: "hidden" }}>
      <div style={{ height: 3, background: `linear-gradient(90deg, ${PL.green}, ${PL.greenLight})` }} />
      <header className="sticky top-0 z-20" style={{ background: `${PL.white}F0`, backdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}` }}>
        <div className="max-w-md mx-auto px-5 py-3.5 flex items-center gap-3.5">
          <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-10 w-10 rounded-2xl object-contain p-1" style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: `0 2px 8px ${PL.green}22` }} />
          <div>
            <h1 className="text-sm font-bold tracking-tight" style={{ fontFamily: serif, color: PL.green }}>Espaço Lamoniê</h1>
            <p className="text-[10px] font-medium tracking-widest uppercase" style={{ color: PL.textLight }}>{subtitle}</p>
          </div>
        </div>
      </header>
      <div className="max-w-md mx-auto px-5 pt-6 pb-10 space-y-5">{children}</div>
    </div>
  );
}
