import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

type Data = {
  code: string; referrer_name: string | null; referrer_type: string;
  discount_type: "percent" | "fixed"; discount_value: number;
  reward_type: string; reward_value: number;
  uses: number; closed: number;
  credit_total: number; credit_used: number; credit_available: number;
  credit_validity_days: number; max_credit_usage_percent: number;
  active: boolean; expires_at: string | null;
};

const fmt = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function ReferrerDashboard() {
  const { token } = useParams();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data: res, error } = await supabase.rpc("get_referrer_dashboard" as any, { p_token: token });
        if (error || !res) { setNotFound(true); return; }
        setData(res as Data);
      } catch { setNotFound(true); }
      finally { setLoading(false); }
    })();
  }, [token]);

  const discountLabel = data ? (data.discount_type === "percent" ? `${data.discount_value}%` : fmt(data.discount_value)) : "";
  const rewardLabel = data
    ? (data.reward_type === "percent_contract" ? `${data.reward_value}% em crédito`
      : data.reward_type === "fixed" ? `${fmt(data.reward_value)} em crédito` : "crédito por metas")
    : "";

  return (
    <div style={{ minHeight: "100dvh", background: "radial-gradient(120% 60% at 50% 0%, #eafaf0, #f4f7f5 60%)", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
      <div style={{ maxWidth: 460, margin: "0 auto", padding: "24px 18px 48px" }}>
        {/* Hero */}
        <div style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 55%, #35896a 100%)", borderRadius: 26, padding: "26px 22px", color: "#fff", boxShadow: "0 14px 38px rgba(20,60,44,0.28)", position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", right: -30, top: -40, width: 150, height: 150, borderRadius: "50%", background: "rgba(255,255,255,0.1)" }} />
          <p style={{ fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.75, margin: 0, fontWeight: 700 }}>Espaço Lamoniê · Programa de indicação</p>
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: "8px 0 0", letterSpacing: "-0.02em" }}>
            {loading ? "Carregando…" : notFound ? "Cupom não encontrado" : `Olá${data?.referrer_name ? ", " + data.referrer_name : ""}! 👋`}
          </h1>
          {!loading && !notFound && data && (
            <p style={{ fontSize: 14, opacity: 0.9, margin: "8px 0 0" }}>
              Seu cupom: <b style={{ background: "rgba(255,255,255,0.18)", padding: "2px 10px", borderRadius: 999 }}>{data.code}</b>
            </p>
          )}
        </div>

        {loading ? (
          <p style={{ textAlign: "center", color: "#5b6b63", marginTop: 40 }}>Carregando seus resultados…</p>
        ) : notFound || !data ? (
          <div style={{ background: "#fff", borderRadius: 22, padding: 28, marginTop: 16, textAlign: "center", boxShadow: "0 8px 24px rgba(20,40,30,.08)" }}>
            <p style={{ fontWeight: 700, color: "#14201a" }}>Link inválido</p>
            <p style={{ fontSize: 14, color: "#5b6b63", marginTop: 6 }}>Confira o link com o Espaço Lamoniê.</p>
          </div>
        ) : (
          <>
            {/* Destaque: crédito disponível */}
            <div style={{ background: "#fff", borderRadius: 22, padding: 22, marginTop: 16, boxShadow: "0 8px 24px rgba(20,40,30,.08)", textAlign: "center" }}>
              <p style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.12em", color: "#9aa8a1", fontWeight: 800, margin: 0 }}>Seu crédito disponível</p>
              <p style={{ fontSize: 40, fontWeight: 900, color: "#0ea65a", margin: "6px 0 0", letterSpacing: "-1.5px" }}>{fmt(data.credit_available)}</p>
              <p style={{ fontSize: 12, color: "#5b6b63", margin: "6px 0 0" }}>
                Já gerado: {fmt(data.credit_total)} · usado: {fmt(data.credit_used)}
              </p>
            </div>

            {/* Métricas */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
              <Card label="Pessoas que usaram" value={String(data.uses)} />
              <Card label="Contratos fechados" value={String(data.closed)} />
            </div>

            {/* Como funciona */}
            <div style={{ background: "#fff", borderRadius: 22, padding: 20, marginTop: 12, boxShadow: "0 8px 24px rgba(20,40,30,.08)" }}>
              <p style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.12em", color: "#9aa8a1", fontWeight: 800, margin: "0 0 10px" }}>Como funciona seu cupom</p>
              <Row k="Quem usa o cupom" v={`${discountLabel} de desconto na locação`} />
              <Row k="Você ganha" v={rewardLabel} />
              <Row k="Liberação" v="após contrato assinado e sinal pago" />
              <Row k="Validade do crédito" v={`${data.credit_validity_days} dias`} />
              <Row k="Uso do crédito" v={`até ${data.max_credit_usage_percent}% de uma locação futura`} />
              {data.expires_at && <Row k="Cupom válido até" v={new Date(data.expires_at).toLocaleDateString("pt-BR")} />}
              <Row k="Status" v={data.active ? "Ativo" : "Inativo"} last />
            </div>

            <p style={{ fontSize: 12, color: "#9aa8a1", textAlign: "center", marginTop: 18 }}>
              O crédito é liberado somente após o contrato indicado ser assinado e o sinal pago. Sujeito à disponibilidade da agenda.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: "#fff", borderRadius: 20, padding: 16, boxShadow: "0 8px 24px rgba(20,40,30,.08)" }}>
      <p style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.1em", color: "#9aa8a1", fontWeight: 800, margin: 0 }}>{label}</p>
      <p style={{ fontSize: 26, fontWeight: 900, color: "#14201a", margin: "4px 0 0" }}>{value}</p>
    </div>
  );
}
function Row({ k, v, last }: { k: string; v: string; last?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: last ? "none" : "1px solid #eef2f0" }}>
      <span style={{ fontSize: 13, color: "#5b6b63" }}>{k}</span>
      <span style={{ fontSize: 13, color: "#14201a", fontWeight: 700, textAlign: "right" }}>{v}</span>
    </div>
  );
}
