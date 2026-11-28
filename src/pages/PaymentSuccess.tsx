import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle, Loader2, MessageCircle } from "lucide-react";
import { motion } from "framer-motion";
import PublicLayout, { PL, serif, sans } from "@/components/PublicLayout";
import { WHATSAPP as WHATSAPP_NUMBER } from "@/lib/venueInfo";



export default function PaymentSuccess() {
  const [params] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contractUrl, setContractUrl] = useState<string | null>(null);

  const externalRef = params.get("external_reference");
  const collectionId = params.get("collection_id");
  const contractRef = externalRef || collectionId;

  useEffect(() => {
    console.log("[PaymentSuccess] URL params:", Object.fromEntries(params.entries()));
  }, []);

  useEffect(() => {
    if (!contractRef) { setLoading(false); return; }
    let cancelled = false;
    const fetchAndRedirect = async () => {
      try {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/contract-public-access?action=get-token&external_reference=${contractRef}`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` } });
        const data = await res.json();
        if (cancelled) return;
        if (data.slug) setContractUrl(`/contrato/${data.slug}`);
        else if (data.token) setContractUrl(`/contrato/acesso?token=${data.token}`);
      } catch {
        if (!cancelled) setError("Não foi possível localizar o contrato automaticamente.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchAndRedirect();
    return () => { cancelled = true; };
  }, [contractRef]);

  useEffect(() => {
    if (!contractUrl) return;
    const timer = setTimeout(() => { window.location.href = contractUrl; }, 3000);
    return () => clearTimeout(timer);
  }, [contractUrl]);

  return (
    <PublicLayout showFooter={false}>
      <div className="min-h-[60vh] flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 28 }}
          className="w-full max-w-sm text-center space-y-6"
          style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: "24px", padding: "40px 32px" }}
        >
          {/* Animated check */}
          <div className="relative mx-auto h-20 w-20">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 400, damping: 17, delay: 0.2 }}
              className="relative h-20 w-20 rounded-full flex items-center justify-center mx-auto"
              style={{ background: "#ECFDF3" }}
            >
              <div className="absolute inset-0 rounded-full animate-ping opacity-40" style={{ background: "#16A34A33" }} />
              <CheckCircle size={36} style={{ color: "#16A34A" }} />
            </motion.div>
          </div>

          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
            <h1 style={{ fontFamily: serif, fontSize: "24px", fontWeight: 700, color: PL.text }}>
              Pagamento confirmado! 🎉
            </h1>
            <p style={{ fontFamily: sans, fontSize: "14px", color: PL.textMuted, marginTop: "8px" }}>
              Seu sinal foi recebido e sua data está reservada.
            </p>
          </motion.div>

          <div>
            {loading ? (
              <div className="flex items-center justify-center gap-2" style={{ color: PL.textMuted }}>
                <Loader2 size={16} className="animate-spin" />
                <span style={{ fontFamily: sans, fontSize: "13px" }}>Localizando seu contrato…</span>
              </div>
            ) : contractUrl ? (
              <div className="flex items-center justify-center gap-2" style={{ color: PL.textMuted }}>
                <Loader2 size={16} className="animate-spin" />
                <span style={{ fontFamily: sans, fontSize: "13px" }}>Redirecionando para seu contrato…</span>
              </div>
            ) : (
              <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>
                {error || "Pagamento concluído. Estamos verificando seu status."}
              </p>
            )}
          </div>

          <div className="space-y-3 pt-2">
            {contractUrl && (
              <a href={contractUrl}
                className="w-full h-12 rounded-2xl flex items-center justify-center font-semibold"
                style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, color: "white", fontFamily: sans, fontSize: "14px", textDecoration: "none" }}>
                Acessar meu contrato
              </a>
            )}
            {!contractUrl && !loading && (
              <button
                className="w-full h-12 rounded-2xl flex items-center justify-center font-semibold"
                style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, color: "white", fontFamily: sans, fontSize: "14px", border: "none", cursor: "pointer" }}
                onClick={() => window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Olá! Acabei de realizar o pagamento do sinal. Podem me ajudar a acessar meu contrato?")}`, "_blank")}
              >
                Falar conosco para acessar o contrato
              </button>
            )}
            <button
              className="w-full h-11 rounded-2xl flex items-center justify-center gap-2 font-semibold"
              style={{ background: PL.white, color: PL.green, border: `1px solid ${PL.border}`, fontFamily: sans, fontSize: "13px", cursor: "pointer" }}
              onClick={() => window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Olá! Acabei de realizar o pagamento do sinal.")}`, "_blank")}
            >
              <MessageCircle size={15} /> Falar no WhatsApp
            </button>
          </div>
        </motion.div>
      </div>
    </PublicLayout>
  );
}
