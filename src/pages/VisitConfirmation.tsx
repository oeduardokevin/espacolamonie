import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Check, MapPin, CalendarPlus, Navigation, ExternalLink, CalendarDays, Clock, Route, AlertCircle } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { motion, AnimatePresence } from "framer-motion";
import RescheduleVisitModal from "@/components/RescheduleVisitModal";
import { PL, serif, sans } from "@/components/PublicLayout";

const DEST_LAT = -19.7925565;
const DEST_LNG = -44.0099977;

function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateTime(distKm: number) {
  const mins = Math.round(distKm / 0.6);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

interface VisitData {
  id: string;
  client_name: string;
  visit_date: string;
  visit_time: string;
  interest_event_date: string | null;
  event_type_desired: string;
  event_value: number;
  deposit_percent: number;
  guest_count: number;
  status: string;
  confirmation_token: string;
  confirmed_at: string | null;
  confirmation_slug: string;
  user_id: string;
}

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const cardStyle = {
  background: PL.white,
  border: `1px solid ${PL.border}`,
  borderRadius: "20px",
};

const containerVariants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.05 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 300, damping: 28 } },
};

export default function VisitConfirmation() {
  const { slug } = useParams<{ slug: string }>();
  const [visit, setVisit] = useState<VisitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [showReschedule, setShowReschedule] = useState(false);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [travelTime, setTravelTime] = useState<string>("");
  const [geoStatus, setGeoStatus] = useState<"idle" | "loading" | "done" | "denied">("idle");

  useEffect(() => {
    if (!slug) return;
    (async () => {
      try {
        const { data, error: err } = await (supabase.from("visits" as any) as any)
          .select("*")
          .eq("confirmation_slug", slug)
          .single();
        if (err || !data) { setError("Visita não encontrada."); return; }
        setVisit(data);
        setConfirmed(!!data.confirmed_at || data.status === "Confirmada");
        const { data: settings } = await supabase
          .from("company_settings")
          .select("address")
          .eq("user_id", data.user_id)
          .maybeSingle();
        if (settings?.address) setAddress(settings.address);
      } catch {
        setError("Erro ao carregar dados.");
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  useEffect(() => {
    if (!confirmed) return;
    setGeoStatus("loading");
    if (!navigator.geolocation) { setGeoStatus("denied"); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const km = haversineDistance(pos.coords.latitude, pos.coords.longitude, DEST_LAT, DEST_LNG);
        setDistanceKm(Math.round(km * 10) / 10);
        setTravelTime(estimateTime(km));
        setGeoStatus("done");
      },
      () => setGeoStatus("denied"),
      { timeout: 10000 }
    );
  }, [confirmed]);

  const handleConfirm = async () => {
    if (!visit || confirming) return;
    setConfirming(true);
    setActionError("");
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/google-calendar-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        keepalive: true,
        body: JSON.stringify({ action: "confirm-visit-public", visit_id: visit.id, confirmation_token: visit.confirmation_token }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || result?.ok === false) throw new Error(result?.error || "Não foi possível confirmar a visita.");
      const confirmedAt = result?.confirmed_at || new Date().toISOString();
      setVisit((current) => current ? { ...current, status: "Confirmada", confirmed_at: confirmedAt } : current);
      setJustConfirmed(true);
      setTimeout(() => {
        setConfirmed(true);
        setTimeout(() => setJustConfirmed(false), 600);
      }, 2000);
    } catch {
      setActionError("Não foi possível confirmar agora. Tente novamente.");
    } finally {
      setConfirming(false);
    }
  };

  const generateICS = () => {
    if (!visit) return;
    const dtStart = `${visit.visit_date.replace(/-/g, "")}T${visit.visit_time.replace(/:/g, "").slice(0, 4)}00`;
    const startH = parseInt(visit.visit_time.slice(0, 2));
    const endH = String(startH + 1).padStart(2, "0");
    const dtEnd = `${visit.visit_date.replace(/-/g, "")}T${endH}${visit.visit_time.slice(3, 5)}00`;
    let description = `Visita ao Espaço Lamoniê`;
    if (visit.event_type_desired) description += `\\nEvento: ${visit.event_type_desired}`;
    if (visit.event_value > 0) description += `\\nValor: ${fmt(visit.event_value)}`;
    if (visit.deposit_percent > 0) description += `\\nSinal: ${visit.deposit_percent}%`;
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Espaço Lamoniê//CRM//PT",
      "BEGIN:VEVENT",
      `DTSTART;TZID=America/Sao_Paulo:${dtStart}`,
      `DTEND;TZID=America/Sao_Paulo:${dtEnd}`,
      `SUMMARY:Visita Espaço Lamoniê`,
      `DESCRIPTION:${description}`,
      address ? `LOCATION:${address}` : "",
      `STATUS:CONFIRMED`, "END:VEVENT", "END:VCALENDAR",
    ].filter(Boolean).join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "visita-espaco-lamonie.ics"; a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: PL.bg }}>
        <div className="h-10 w-10 rounded-full border-2 animate-spin" style={{ borderColor: PL.green, borderTopColor: "transparent" }} />
        <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Carregando…</p>
      </div>
    );
  }

  if (error || !visit) {
    return (
      <div className="min-h-screen flex items-center justify-center p-5" style={{ background: PL.bg }}>
        <div className="rounded-3xl p-8 text-center space-y-4 max-w-sm w-full" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
          <div className="h-14 w-14 rounded-full flex items-center justify-center mx-auto" style={{ background: "#FEF2F2" }}>
            <AlertCircle size={24} style={{ color: "#DC2626" }} />
          </div>
          <h1 style={{ fontFamily: serif, fontSize: "20px", fontWeight: 700, color: PL.text }}>Visita não encontrada</h1>
          <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>{error || "Verifique o link e tente novamente."}</p>
        </div>
      </div>
    );
  }

  const visitDateFmt = format(new Date(visit.visit_date + "T12:00:00"), "dd 'de' MMMM 'de' yyyy", { locale: ptBR });
  const timeFmt = visit.visit_time.slice(0, 5);
  const depositValue = visit.event_value > 0 && visit.deposit_percent > 0
    ? visit.event_value * visit.deposit_percent / 100 : 0;
  const mapsUrl = address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Espaço Lamoniê Rua Cascadura 380 Ribeirão das Neves MG")}`;
  const wazeUrl = address
    ? `https://waze.com/ul?q=${encodeURIComponent(address)}`
    : `https://waze.com/ul?q=${encodeURIComponent("Espaço Lamoniê Rua Cascadura 380 Ribeirão das Neves MG")}`;

  // Celebration overlay
  if (justConfirmed && !confirmed) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4" style={{ background: PL.bg }}>
        <motion.div
          className="text-center space-y-5"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
        >
          <motion.div
            className="mx-auto h-24 w-24 rounded-full flex items-center justify-center"
            style={{ background: "#ECFDF3" }}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 17, delay: 0.1 }}
          >
            <Check size={44} style={{ color: "#16A34A" }} />
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
            <h1 style={{ fontFamily: serif, fontSize: "26px", fontWeight: 700, color: PL.text }}>Visita confirmada! 🎉</h1>
            <p style={{ fontFamily: sans, fontSize: "14px", color: PL.textMuted, marginTop: "8px" }}>Preparando detalhes…</p>
          </motion.div>
        </motion.div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100dvh", background: PL.bg, fontFamily: sans }}>
      {/* Brand top bar */}
      <div style={{ height: "3px", background: `linear-gradient(90deg, ${PL.green} 0%, #3A9466 50%, ${PL.green} 100%)` }} />

      {/* Sticky header */}
      <header className="sticky top-0 z-30" style={{ background: "rgba(250,248,244,0.92)", backdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}` }}>
        <div className="max-w-lg mx-auto px-5 py-3.5 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: "0 2px 8px rgba(31,77,58,0.12)" }}>
            <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-7 w-7 object-contain" />
          </div>
          <div>
            <p style={{ fontFamily: sans, fontWeight: 600, fontSize: "14px", color: PL.green, lineHeight: 1.1 }}>Espaço Lamoniê</p>
            <p style={{ fontFamily: sans, fontSize: "10px", color: PL.textLight, letterSpacing: "0.06em" }}>Confirmação de Visita</p>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-5 py-8">
        <motion.div className="space-y-5" variants={containerVariants} initial="hidden" animate="show">

          {/* Visit info card */}
          <motion.div variants={cardVariants} style={cardStyle} className="overflow-hidden">
            <div style={{ padding: "20px 24px 16px", borderBottom: `1px solid ${PL.border}` }}>
              <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight, marginBottom: "4px" }}>
                Confirmação de visita
              </p>
              <p style={{ fontFamily: serif, fontSize: "22px", fontWeight: 700, color: PL.text }}>{visit.client_name}</p>
            </div>

            <div style={{ padding: "16px 24px" }} className="space-y-3">
              <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight }}>
                Detalhes
              </p>
              {[
                visit.event_type_desired ? { label: "Tipo de evento", value: visit.event_type_desired } : null,
                visit.interest_event_date ? { label: "Data de interesse", value: format(new Date(visit.interest_event_date + "T12:00:00"), "dd/MM/yyyy") } : null,
                { label: "Data da visita", value: visitDateFmt },
                { label: "Horário", value: timeFmt },
              ].filter(Boolean).map(row => (
                <div key={row!.label} className="flex justify-between" style={{ fontFamily: sans, fontSize: "13px" }}>
                  <span style={{ color: PL.textMuted }}>{row!.label}</span>
                  <span style={{ fontWeight: 600, color: PL.text }}>{row!.value}</span>
                </div>
              ))}

              {confirmed && (
                <div className="flex justify-between items-center" style={{ fontFamily: sans, fontSize: "13px" }}>
                  <span style={{ color: PL.textMuted }}>Status</span>
                  <span className="flex items-center gap-1.5 font-semibold" style={{ color: "#16A34A" }}>
                    <Check size={13} /> Confirmada
                  </span>
                </div>
              )}
            </div>

            {(visit.event_value > 0 || depositValue > 0) && (
              <div style={{ padding: "16px 24px", borderTop: `1px solid ${PL.border}` }} className="space-y-3">
                <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight }}>
                  Valores estimados
                </p>
                {visit.event_value > 0 && (
                  <div className="flex justify-between" style={{ fontFamily: sans, fontSize: "13px" }}>
                    <span style={{ color: PL.textMuted }}>Valor do espaço</span>
                    <span style={{ fontWeight: 700, color: PL.text }}>{fmt(visit.event_value)}</span>
                  </div>
                )}
                {depositValue > 0 && (
                  <div className="flex justify-between" style={{ fontFamily: sans, fontSize: "13px" }}>
                    <span style={{ color: PL.textMuted }}>Sinal ({visit.deposit_percent}%)</span>
                    <span style={{ fontWeight: 700, color: PL.green }}>{fmt(depositValue)}</span>
                  </div>
                )}
              </div>
            )}
          </motion.div>

          {/* Actions */}
          <AnimatePresence mode="wait">
            {!confirmed ? (
              <motion.div key="actions" variants={cardVariants} className="space-y-3">
                <motion.button
                  onClick={handleConfirm}
                  disabled={confirming}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  className="w-full h-14 rounded-2xl flex items-center justify-center gap-2 font-bold"
                  style={{
                    background: confirming ? PL.bg : `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`,
                    color: confirming ? PL.textMuted : "white",
                    fontFamily: sans, fontSize: "15px",
                    border: confirming ? `1px solid ${PL.border}` : "none",
                    cursor: confirming ? "not-allowed" : "pointer",
                    boxShadow: confirming ? "none" : `0 4px 20px rgba(31,77,58,0.28)`,
                  }}
                >
                  <Check size={20} />
                  {confirming ? "Confirmando…" : "Confirmar presença"}
                </motion.button>
                <button
                  onClick={() => setShowReschedule(true)}
                  className="w-full h-14 rounded-2xl flex items-center justify-center gap-2 font-semibold"
                  style={{ background: PL.white, color: PL.green, border: `1px solid ${PL.border}`, fontFamily: sans, fontSize: "14px", cursor: "pointer" }}
                >
                  <CalendarDays size={18} /> Reagendar visita
                </button>
                {actionError && (
                  <p style={{ fontFamily: sans, fontSize: "13px", color: "#DC2626", background: "#FEF2F2", padding: "10px 14px", borderRadius: "12px", textAlign: "center" }}>
                    {actionError}
                  </p>
                )}
              </motion.div>
            ) : (
              <motion.div key="confirmed" className="space-y-4" variants={containerVariants} initial="hidden" animate="show">
                {/* Success */}
                <motion.div variants={cardVariants} className="rounded-2xl p-5 text-center space-y-3" style={{ background: "#ECFDF3", border: "1px solid #16A34A22" }}>
                  <div className="h-12 w-12 rounded-full flex items-center justify-center mx-auto" style={{ background: "#DCFCE7" }}>
                    <Check size={24} style={{ color: "#16A34A" }} />
                  </div>
                  <p style={{ fontFamily: serif, fontSize: "20px", fontWeight: 700, color: "#15803D" }}>Visita Confirmada!</p>
                  <p style={{ fontFamily: sans, fontSize: "13px", color: "#16A34A" }}>Nos vemos em breve no Espaço Lamoniê!</p>
                </motion.div>

                {/* Map */}
                <motion.div variants={cardVariants} className="rounded-2xl overflow-hidden" style={{ background: PL.white, border: `1px solid ${PL.border}` }}>
                  <div style={{ padding: "18px 20px 12px" }}>
                    <p style={{ fontFamily: serif, fontSize: "16px", fontWeight: 600, color: PL.text }}>Como chegar</p>
                    <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted, marginTop: "2px" }}>Espaço Lamoniê — Ribeirão das Neves, MG</p>
                  </div>
                  <div className="relative w-full h-[220px]">
                    <iframe
                      title="Mapa Espaço Lamoniê"
                      src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3749.5!2d-44.01!3d-19.7926!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0xa68f59ef5f5b1d%3A0x4d97bdc51aceaa15!2sEspa%C3%A7o%20Lamoni%C3%AA!5e0!3m2!1spt-BR!2sbr!4v1"
                      className="w-full h-full border-0"
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      allowFullScreen
                    />
                  </div>
                  <div style={{ padding: "14px 20px 16px" }} className="space-y-3">
                    <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 500, color: PL.text }}>
                      R. Cascadura, 380 — Botafogo (Justinópolis), Ribeirão das Neves - MG
                    </p>

                    {/* Travel time */}
                    <div className="rounded-xl p-3 flex items-center gap-3" style={{ background: PL.bg }}>
                      {geoStatus === "loading" && (
                        <>
                          <div className="h-4 w-4 rounded-full border-2 animate-spin" style={{ borderColor: PL.green, borderTopColor: "transparent" }} />
                          <span style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Calculando distância…</span>
                        </>
                      )}
                      {geoStatus === "done" && distanceKm !== null && (
                        <>
                          <Route size={15} style={{ color: PL.green, flexShrink: 0 }} />
                          <div className="flex-1">
                            <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 600, color: PL.text }}>{distanceKm} km — ~{travelTime}</p>
                            <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textMuted }}>{distanceKm <= 5 ? "Você está pertinho! 🎉" : "Tempo estimado de carro"}</p>
                          </div>
                          <Clock size={13} style={{ color: PL.textLight, flexShrink: 0 }} />
                        </>
                      )}
                      {geoStatus === "denied" && (
                        <>
                          <MapPin size={15} style={{ color: PL.textLight, flexShrink: 0 }} />
                          <span style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Veja a rota no mapa acima</span>
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => window.open(mapsUrl, "_blank")}
                        className="h-12 rounded-xl flex items-center justify-center gap-2 font-semibold text-sm"
                        style={{ background: "#34A853", color: "white", border: "none", cursor: "pointer", fontFamily: sans }}
                      >
                        <Navigation size={16} /> Google Maps
                      </button>
                      <button
                        onClick={() => window.open(wazeUrl, "_blank")}
                        className="h-12 rounded-xl flex items-center justify-center gap-2 font-semibold text-sm"
                        style={{ background: "#33CCFF", color: "white", border: "none", cursor: "pointer", fontFamily: sans }}
                      >
                        <ExternalLink size={16} /> Waze
                      </button>
                    </div>
                  </div>
                </motion.div>

                {/* Calendar + Reschedule */}
                <motion.div variants={cardVariants} className="space-y-3">
                  <button
                    onClick={generateICS}
                    className="w-full h-14 rounded-2xl flex items-center justify-center gap-2 font-semibold"
                    style={{ background: PL.white, color: PL.green, border: `1px solid ${PL.border}`, fontFamily: sans, fontSize: "14px", cursor: "pointer" }}
                  >
                    <CalendarPlus size={18} /> Adicionar à agenda
                  </button>
                  <button
                    onClick={() => setShowReschedule(true)}
                    className="w-full h-14 rounded-2xl flex items-center justify-center gap-2 font-semibold"
                    style={{ background: PL.white, color: PL.textMuted, border: `1px solid ${PL.border}`, fontFamily: sans, fontSize: "14px", cursor: "pointer" }}
                  >
                    <CalendarDays size={18} /> Reagendar visita
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Footer note */}
          <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textLight, textAlign: "center", paddingTop: "8px" }}>
            Espaço Lamoniê © {new Date().getFullYear()}
          </p>
        </motion.div>
      </div>

      {visit && (
        <RescheduleVisitModal
          open={showReschedule}
          onClose={() => setShowReschedule(false)}
          visitId={visit.id}
          confirmationToken={visit.confirmation_token}
          clientName={visit.client_name}
          onSuccess={(newDate, newTime) => {
            setVisit({ ...visit, visit_date: newDate, visit_time: newTime, confirmed_at: null, status: "Agendada" });
            setConfirmed(false);
            setShowReschedule(false);
          }}
        />
      )}
    </div>
  );
}
