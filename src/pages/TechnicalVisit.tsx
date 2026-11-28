import { useState, useEffect, useCallback } from "react";
import { format, startOfDay, isBefore, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { motion, AnimatePresence } from "framer-motion";
import {
  Wrench, Loader2, ChevronRight, CheckCircle2, CalendarDays, Clock, User,
  Phone, PartyPopper, AlertCircle, ArrowLeft,
} from "lucide-react";
import { VISIT_RULES, waLink, WHATSAPP_DISPLAY } from "@/lib/venueInfo";

const PL = {
  green: "#1F4D3A", greenLight: "#2D7A50", gold: "#C9A84C",
  bg: "#FAF8F4", white: "#FFFFFF", text: "#111827",
  textMuted: "#6B7280", textLight: "#9CA3AF", border: "#EDE9E3",
  // Laranja: a mesma família da cor que a visita técnica recebe na agenda.
  tec: "#B45309", tecSoft: "#FEF3C7", tecBorder: "#FCD34D",
};
const serif = "'Playfair Display', serif";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

async function callBooking(action: string, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/public-booking`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json.error || "Erro na requisição"), { payload: json });
  return json;
}

function errorMessage(error: unknown, fallback = "Erro na requisição") {
  return error instanceof Error ? error.message : fallback;
}

function phoneMask(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

const dataBR = (iso: string) => format(parseISO(iso + "T12:00:00"), "dd 'de' MMMM 'de' yyyy", { locale: ptBR });

/**
 * A classe `capitalize` do Tailwind põe maiúscula em toda palavra e vira
 * "Quarta-Feira, 02 De Setembro". Aqui sobe só a primeira letra.
 */
const primeiraMaiuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const dataExtenso = (d: Date) => primeiraMaiuscula(format(d, "EEEE, dd 'de' MMMM", { locale: ptBR }));

interface ContratoEncontrado {
  contractId: string;
  clientName: string;
  eventDate: string;
  eventType: string;
  guestCount: number;
  technicalVisit: { id: string; visitDate: string; visitTime: string; status: string; slug: string | null } | null;
}
interface Slot { time: string; available: boolean }

/**
 * Agendamento de visita técnica.
 *
 * Quem já fechou contrato volta ao espaço com decorador, buffet ou fotógrafo
 * para tirar medidas. A identificação é por nome + telefone porque são os dois
 * dados que a cliente sabe de cor e que, juntos, só quem fechou conosco tem —
 * sem inventar login nem número de contrato para ela decorar.
 */
export default function TechnicalVisit({ onVoltar }: { onVoltar: () => void }) {
  const [etapa, setEtapa] = useState<"identificar" | "data" | "hora" | "confirmar" | "pronto">("identificar");

  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [contratos, setContratos] = useState<ContratoEncontrado[]>([]);
  const [contrato, setContrato] = useState<ContratoEncontrado | null>(null);

  const [dias, setDias] = useState<number[]>([VISIT_RULES.weekday]);
  const [ocupadas, setOcupadas] = useState<Set<string>>(new Set());
  const [data, setData] = useState<Date | undefined>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [carregandoSlots, setCarregandoSlots] = useState(false);
  const [hora, setHora] = useState<string | null>(null);
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [confirmado, setConfirmado] = useState<{ visitDate: string; visitTime: string; clientName: string } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/booking_schedule_settings?select=allowed_days&limit=1`, { headers: { apikey: SUPABASE_KEY } });
        const d = await res.json();
        if (Array.isArray(d) && d[0]?.allowed_days) setDias(d[0].allowed_days);
      } catch { /* usa o padrão */ }
      try {
        const inicio = format(startOfDay(new Date()), "yyyy-MM-dd");
        const fim = format(new Date(new Date().getFullYear(), new Date().getMonth() + 6, 0), "yyyy-MM-dd");
        const d = await callBooking("get-busy-event-dates", { start_date: inicio, end_date: fim });
        setOcupadas(new Set<string>(d.busy_dates || []));
      } catch { /* silencioso */ }
    })();
  }, []);

  const dataDesabilitada = useCallback((d: Date) => {
    if (isBefore(d, startOfDay(new Date()))) return true;
    if (!dias.includes(d.getDay())) return true;
    if (ocupadas.has(format(d, "yyyy-MM-dd"))) return true;
    // A visita técnica precisa acontecer antes do dia do evento.
    if (contrato && format(d, "yyyy-MM-dd") >= contrato.eventDate) return true;
    return false;
  }, [dias, ocupadas, contrato]);

  async function identificar() {
    setErro(null);
    if (nome.trim().split(/\s+/).filter((t) => t.length > 1).length < 2) {
      setErro("Digite seu nome e sobrenome, como está no contrato.");
      return;
    }
    if (telefone.replace(/\D/g, "").length < 10) {
      setErro("Digite um telefone válido com DDD.");
      return;
    }
    setBuscando(true);
    try {
      const r = await callBooking("find-contract", { clientName: nome.trim(), clientPhone: telefone });
      if (!r.found || !r.contracts?.length) {
        setErro("Não encontramos um contrato com esses dados. Confira o nome e o telefone que você usou ao fechar, ou fale com a gente pelo WhatsApp.");
        return;
      }
      setContratos(r.contracts);
      if (r.contracts.length === 1) setContrato(r.contracts[0]);
      setEtapa("data");
    } catch (e: unknown) {
      setErro(errorMessage(e));
    } finally {
      setBuscando(false);
    }
  }

  const buscarSlots = useCallback(async (d: Date) => {
    setCarregandoSlots(true); setSlots([]); setHora(null);
    try {
      const r = await callBooking("get-available-slots", { date: format(d, "yyyy-MM-dd") });
      setSlots(r.slots || []);
    } catch (e: unknown) {
      setErro(errorMessage(e));
    } finally {
      setCarregandoSlots(false);
    }
  }, []);

  useEffect(() => { if (data) { buscarSlots(data); setEtapa("hora"); } }, [data, buscarSlots]);

  async function agendar() {
    if (!contrato || !data || !hora) return;
    setEnviando(true); setErro(null);
    try {
      const r = await callBooking("book-technical-visit", {
        contractId: contrato.contractId,
        clientPhone: telefone,
        visitDate: format(data, "yyyy-MM-dd"),
        visitTime: hora,
        notes: obs.trim(),
      });
      setConfirmado(r.visit);
      setEtapa("pronto");
    } catch (e: unknown) {
      const message = errorMessage(e);
      setErro(message);
      if (message.includes("indisponível")) { buscarSlots(data); setEtapa("hora"); }
    } finally {
      setEnviando(false);
    }
  }

  const cartao = "rounded-3xl overflow-hidden";
  const cartaoStyle = { background: PL.white, border: `1px solid ${PL.border}` };
  const anim = { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 } };

  // ---------------------------------------------------------------- pronto
  if (etapa === "pronto" && confirmado) {
    return (
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        <div className={cartao} style={{ ...cartaoStyle, boxShadow: `0 8px 32px ${PL.green}12` }}>
          <div className="px-6 pt-8 pb-6 text-center" style={{ background: PL.tecSoft }}>
            <div className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-4" style={{ background: PL.white, boxShadow: `0 4px 16px ${PL.tec}30` }}>
              <CheckCircle2 className="w-8 h-8" style={{ color: PL.tec }} />
            </div>
            <h2 className="text-xl font-bold" style={{ fontFamily: serif, color: PL.text }}>Visita técnica agendada!</h2>
            <p className="text-sm mt-1" style={{ color: PL.tec }}>Pode trazer quem for te ajudar na montagem</p>
          </div>
          <div className="px-6 py-5 space-y-3">
            {[
              { i: <User className="w-4 h-4" style={{ color: PL.green }} />, t: confirmado.clientName, b: true },
              { i: <CalendarDays className="w-4 h-4" style={{ color: PL.green }} />, t: dataExtenso(parseISO(confirmado.visitDate + "T12:00:00")) },
              { i: <Clock className="w-4 h-4" style={{ color: PL.green }} />, t: `${confirmado.visitTime}h` },
              { i: <PartyPopper className="w-4 h-4" style={{ color: PL.green }} />, t: contrato ? `Seu evento: ${dataBR(contrato.eventDate)}` : "" },
            ].filter((r) => r.t).map((r, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: `${PL.green}0D` }}>{r.i}</div>
                <span className={`text-sm ${r.b ? "font-semibold" : ""}`} style={{ color: r.b ? PL.text : PL.textMuted }}>{r.t}</span>
              </div>
            ))}
          </div>
        </div>
        <a href={waLink("Olá! Acabei de agendar minha visita técnica pelo site. 💚")} target="_blank" rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl font-semibold text-sm"
          style={{ background: "#25D366", color: PL.white, textDecoration: "none" }}>
          Falar pelo WhatsApp
        </a>
        <div className="rounded-2xl px-5 py-4 text-center space-y-1.5" style={{ background: "#FFFBEB", border: "1px solid #FDE68A" }}>
          <p className="text-xs font-semibold" style={{ color: "#92400E" }}>Precisa remarcar ou cancelar?</p>
          <p className="text-[11px] leading-relaxed" style={{ color: "#B45309" }}>
            Fale com a gente: <a href={waLink("Olá! Preciso remarcar minha visita técnica.")} target="_blank" rel="noopener noreferrer" className="font-bold underline">{WHATSAPP_DISPLAY}</a>
          </p>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho da modalidade */}
      <div className="rounded-3xl p-5 relative overflow-hidden" style={{ background: PL.tecSoft, border: `1px solid ${PL.tecBorder}` }}>
        <button onClick={onVoltar} className="flex items-center gap-1.5 text-[11px] font-semibold mb-3" style={{ background: "none", border: "none", padding: 0, color: PL.tec, cursor: "pointer" }}>
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para a visita comum
        </button>
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: PL.white }}>
            <Wrench className="w-5 h-5" style={{ color: PL.tec }} />
          </span>
          <div>
            <h2 className="text-lg font-bold leading-snug" style={{ fontFamily: serif, color: "#78350F" }}>Visita técnica</h2>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: PL.tec }}>
              Para quem já fechou contrato. Traga decorador, buffet ou fotógrafo para tirar medidas antes do grande dia.
            </p>
          </div>
        </div>
      </div>

      {erro && (
        <div className="rounded-2xl px-4 py-3 flex items-start gap-2.5 text-sm" style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#DC2626" }}>
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      <AnimatePresence mode="wait">
        {/* ------------------------------------------------ 1. IDENTIFICAR */}
        {etapa === "identificar" && (
          <motion.div key="id" {...anim} className={cartao} style={cartaoStyle}>
            <div className="px-5 pt-5 pb-1 text-center">
              <h3 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Vamos achar seu contrato</h3>
              <p className="text-xs mt-1" style={{ color: PL.textMuted }}>
                Use o mesmo nome e telefone que você passou ao fechar conosco.
              </p>
            </div>
            <div className="px-5 py-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="vt-nome" className="text-xs font-semibold" style={{ color: PL.text }}>Nome e sobrenome *</Label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: PL.textLight }} />
                  <Input id="vt-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Amanda Ribeiro"
                    className="pl-9 h-11 rounded-xl" autoComplete="name" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vt-tel" className="text-xs font-semibold" style={{ color: PL.text }}>Telefone (WhatsApp) *</Label>
                <div className="relative">
                  <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: PL.textLight }} />
                  <Input id="vt-tel" value={telefone} onChange={(e) => setTelefone(phoneMask(e.target.value))} placeholder="(31) 99999-9999"
                    inputMode="tel" autoComplete="tel" className="pl-9 h-11 rounded-xl" />
                </div>
              </div>
              <motion.button whileTap={{ scale: 0.97 }} onClick={identificar} disabled={buscando}
                className="w-full h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
                style={{ background: `linear-gradient(135deg, ${PL.green}, ${PL.greenLight})`, color: PL.white, border: "none", cursor: buscando ? "wait" : "pointer" }}>
                {buscando ? <><Loader2 className="w-4 h-4 animate-spin" /> Procurando…</> : <>Continuar <ChevronRight className="w-4 h-4" /></>}
              </motion.button>
              <p className="text-[11px] leading-relaxed text-center" style={{ color: PL.textLight }}>
                Usamos os dois dados só para localizar seu contrato. Nada é exibido além do seu nome e da data do seu evento.
              </p>
            </div>
          </motion.div>
        )}

        {/* ------------------------------------------------ 2. DATA */}
        {etapa === "data" && (
          <motion.div key="data" {...anim} className="space-y-4">
            {/* Confirmação de identidade: nome, telefone e data do evento. */}
            {contratos.length > 1 && !contrato && (
              <div className={cartao} style={cartaoStyle}>
                <div className="px-5 pt-5 pb-2">
                  <h3 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Qual evento?</h3>
                  <p className="text-xs mt-0.5" style={{ color: PL.textMuted }}>Encontramos mais de um contrato no seu nome.</p>
                </div>
                <div className="px-5 pb-5 space-y-2">
                  {contratos.map((c) => (
                    <button key={c.contractId} onClick={() => setContrato(c)}
                      className="w-full text-left rounded-2xl px-4 py-3 flex items-center gap-3"
                      style={{ background: PL.bg, border: `1px solid ${PL.border}`, cursor: "pointer" }}>
                      <PartyPopper className="w-4 h-4 shrink-0" style={{ color: PL.green }} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold" style={{ color: PL.text }}>{c.eventType}</span>
                        <span className="block text-xs" style={{ color: PL.textMuted }}>{dataBR(c.eventDate)}</span>
                      </span>
                      <ChevronRight className="w-4 h-4" style={{ color: PL.textLight }} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {contrato && (
              <>
                <div className="rounded-2xl px-4 py-3.5" style={{ background: `${PL.green}0A`, border: `1px solid ${PL.green}22` }}>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: PL.greenLight }}>Contrato localizado</p>
                  <p className="text-sm font-bold" style={{ color: PL.text }}>{contrato.clientName}</p>
                  <p className="text-xs mt-0.5" style={{ color: PL.textMuted }}>{telefone}</p>
                  <p className="text-xs mt-1.5" style={{ color: PL.text }}>
                    <span style={{ color: PL.textMuted }}>Seu evento: </span>
                    <b>{contrato.eventType}</b> · {dataBR(contrato.eventDate)}
                  </p>
                </div>

                {contrato.technicalVisit ? (
                  <div className={cartao} style={{ ...cartaoStyle, borderColor: PL.tecBorder }}>
                    <div className="px-5 py-5 text-center space-y-2">
                      <Wrench className="w-6 h-6 mx-auto" style={{ color: PL.tec }} />
                      <h3 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Você já tem visita técnica marcada</h3>
                      <p className="text-sm" style={{ color: PL.text }}>
                        {dataExtenso(parseISO(contrato.technicalVisit.visitDate + "T12:00:00"))} às {contrato.technicalVisit.visitTime}h
                      </p>
                      <p className="text-xs leading-relaxed" style={{ color: PL.textMuted }}>
                        É uma por contrato. Para mudar o dia ou o horário, fale com a gente pelo WhatsApp.
                      </p>
                      <a href={waLink(`Olá! Preciso remarcar minha visita técnica do dia ${format(parseISO(contrato.technicalVisit.visitDate + "T12:00:00"), "dd/MM")}.`)}
                        target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 w-full mt-2 py-3 rounded-xl font-semibold text-sm"
                        style={{ background: "#25D366", color: PL.white, textDecoration: "none" }}>
                        Remarcar pelo WhatsApp
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className={cartao} style={cartaoStyle}>
                    <div className="px-5 pt-5 pb-2 text-center">
                      <h3 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Qual dia prefere?</h3>
                      <p className="text-xs mt-0.5" style={{ color: PL.textMuted }}>
                        {VISIT_RULES.weekdayLabelPlural}, {VISIT_RULES.hoursLabel} — até a véspera do seu evento
                      </p>
                    </div>
                    <div className="flex justify-center px-2 pb-5">
                      <Calendar mode="single" selected={data} onSelect={setData} disabled={dataDesabilitada}
                        locale={ptBR} className="p-3 pointer-events-auto" fromDate={new Date()} />
                    </div>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}

        {/* ------------------------------------------------ 3. HORA */}
        {etapa === "hora" && (
          <motion.div key="hora" {...anim} className={cartao} style={cartaoStyle}>
            <div className="px-5 pt-5 pb-3 text-center">
              <h3 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Escolha o horário</h3>
              {data && <p className="text-xs mt-0.5" style={{ color: PL.textMuted }}>{dataExtenso(data)}</p>}
            </div>
            <div className="px-5 pb-5">
              {carregandoSlots ? (
                <div className="flex flex-col items-center justify-center py-10 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin" style={{ color: PL.green }} />
                  <span className="text-xs" style={{ color: PL.textMuted }}>Verificando disponibilidade…</span>
                </div>
              ) : slots.length === 0 ? (
                <p className="text-center text-sm py-6" style={{ color: PL.textMuted }}>Não há horários livres nesta data.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {slots.map((s) => (
                    <button key={s.time} disabled={!s.available} onClick={() => setHora(s.time)}
                      className="relative py-3 rounded-xl text-sm font-semibold transition-all border-2"
                      style={{
                        background: !s.available ? "#F9FAFB" : hora === s.time ? PL.green : PL.white,
                        color: !s.available ? PL.textLight : hora === s.time ? PL.white : PL.text,
                        borderColor: !s.available ? "transparent" : hora === s.time ? PL.green : PL.border,
                        cursor: !s.available ? "not-allowed" : "pointer",
                      }}>
                      {s.time}
                      {!s.available && <span className="absolute inset-0 flex items-center justify-center"><span className="w-8 h-px bg-gray-300 rotate-[-20deg] block" /></span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-2.5 px-5 pb-5">
              <button onClick={() => { setEtapa("data"); setData(undefined); }}
                className="flex-1 h-11 rounded-xl font-semibold text-sm"
                style={{ background: PL.white, border: `1px solid ${PL.border}`, color: PL.text, cursor: "pointer" }}>
                Voltar
              </button>
              <motion.button whileTap={{ scale: 0.97 }} onClick={() => hora && setEtapa("confirmar")} disabled={!hora}
                className="flex-1 h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-1"
                style={{
                  background: hora ? `linear-gradient(135deg, ${PL.green}, ${PL.greenLight})` : "#E5E7EB",
                  color: hora ? PL.white : PL.textLight, border: "none", cursor: hora ? "pointer" : "not-allowed",
                }}>
                Continuar <ChevronRight className="w-4 h-4" />
              </motion.button>
            </div>
          </motion.div>
        )}

        {/* ------------------------------------------------ 4. CONFIRMAR */}
        {etapa === "confirmar" && contrato && data && hora && (
          <motion.div key="conf" {...anim} className={cartao} style={cartaoStyle}>
            <div className="px-5 pt-5 pb-2 text-center">
              <h3 className="text-base font-bold" style={{ fontFamily: serif, color: PL.text }}>Confira antes de confirmar</h3>
            </div>
            <div className="px-5 pb-4 space-y-2.5">
              {[
                ["Nome", contrato.clientName],
                ["Telefone", telefone],
                ["Seu evento", `${contrato.eventType} · ${dataBR(contrato.eventDate)}`],
                ["Visita técnica", `${dataExtenso(data)} às ${hora}h`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-4 text-sm">
                  <span className="shrink-0" style={{ color: PL.textMuted }}>{k}</span>
                  <span className="text-right font-semibold" style={{ color: PL.text }}>{v}</span>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="vt-obs" className="text-xs font-semibold" style={{ color: PL.text }}>Quem vem com você? (opcional)</Label>
                <Textarea id="vt-obs" value={obs} onChange={(e) => setObs(e.target.value)} rows={3}
                  placeholder="Ex.: decoradora e o buffet, para medir o salão" className="rounded-xl text-sm" />
              </div>
              <div className="flex gap-2.5">
                <button onClick={() => setEtapa("hora")} className="flex-1 h-11 rounded-xl font-semibold text-sm"
                  style={{ background: PL.white, border: `1px solid ${PL.border}`, color: PL.text, cursor: "pointer" }}>
                  Voltar
                </button>
                <motion.button whileTap={{ scale: 0.97 }} onClick={agendar} disabled={enviando}
                  className="flex-[1.6] h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
                  style={{ background: `linear-gradient(135deg, ${PL.green}, ${PL.greenLight})`, color: PL.white, border: "none", cursor: enviando ? "wait" : "pointer" }}>
                  {enviando ? <><Loader2 className="w-4 h-4 animate-spin" /> Agendando…</> : "Confirmar visita técnica"}
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
