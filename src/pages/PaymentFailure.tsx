import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { XCircle, MessageCircle, RotateCcw } from "lucide-react";
import { motion } from "framer-motion";
import PublicLayout, { PL, serif, sans } from "@/components/PublicLayout";
import { WHATSAPP as WHATSAPP_NUMBER } from "@/lib/venueInfo";


export default function PaymentFailure() {
  const [params] = useSearchParams();
  const [contractUrl, setContractUrl] = useState<string | null>(null);
  const externalRef = params.get("external_reference") || params.get("collection_id");

  useEffect(() => {
    console.log("[PaymentFailure] URL params:", Object.fromEntries(params.entries()));
  }, []);

  useEffect(() => {
    if (!externalRef) return;
    const fetchToken = async () => {
      try {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/contract-public-access?action=get-token&external_reference=${externalRef}`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` } });
        const data = await res.json();
        if (data.slug) setContractUrl(`/contrato/${data.slug}`);
        else if (data.token) setContractUrl(`/contrato/acesso?token=${data.token}`);
      } catch { console.error("[PaymentFailure] Error fetching contract"); }
    };
    fetchToken();
  }, [externalRef]);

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
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 17, delay: 0.2 }}
            className="h-20 w-20 rounded-full flex items-center justify-center mx-auto"
            style={{ background: "#FEF2F2" }}
          >
            <XCircle size={36} style={{ color: "#DC2626" }} />
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
            <h1 style={{ fontFamily: serif, fontSize: "24px", fontWeight: 700, color: PL.text }}>Pagamento não aprovado</h1>
            <p style={{ fontFamily: sans, fontSize: "14px", color: PL.textMuted, marginTop: "8px" }}>
              Houve um problema com seu pagamento. Você pode tentar novamente ou entrar em contato conosco.
            </p>
          </motion.div>

          <div className="space-y-3 pt-2">
            {contractUrl ? (
              <a href={contractUrl}
                className="w-full h-12 rounded-2xl flex items-center justify-center gap-2 font-semibold"
                style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, color: "white", fontFamily: sans, fontSize: "14px", textDecoration: "none" }}>
                <RotateCcw size={16} /> Voltar ao contrato e tentar novamente
              </a>
            ) : (
              <button
                className="w-full h-12 rounded-2xl flex items-center justify-center gap-2 font-semibold"
                style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, color: "white", fontFamily: sans, fontSize: "14px", border: "none", cursor: "pointer" }}
                onClick={() => window.history.back()}
              >
                <RotateCcw size={16} /> Tentar novamente
              </button>
            )}
            <button
              className="w-full h-11 rounded-2xl flex items-center justify-center gap-2 font-semibold"
              style={{ background: PL.white, color: PL.green, border: `1px solid ${PL.border}`, fontFamily: sans, fontSize: "13px", cursor: "pointer" }}
              onClick={() => window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Olá! Meu pagamento não foi aprovado, podem me ajudar?")}`, "_blank")}
            >
              <MessageCircle size={15} /> Falar no WhatsApp
            </button>
          </div>
        </motion.div>
      </div>
    </PublicLayout>
  );
}
