import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { CheckCircle, Key, AlertTriangle, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { PL, serif, sans } from "@/components/PublicLayout";
import { docLabel, formatDoc } from "@/lib/document";

const green = PL.green;
const greenLight = PL.greenLight;
const gold = PL.gold;

export default function KeyDeliverySign() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [term, setTerm] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState("");

  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const rubCanvasRef = useRef<HTMLCanvasElement>(null);
  const [sigDrawing, setSigDrawing] = useState(false);
  const [rubDrawing, setRubDrawing] = useState(false);
  const [hasSig, setHasSig] = useState(false);
  const [hasRub, setHasRub] = useState(false);

  useEffect(() => {
    if (!token) { setError("Token inválido"); setLoading(false); return; }
    // Busca apenas o termo deste token (função segura no servidor).
    (supabase.rpc as any)("get_key_delivery_by_token", { p_token: token })
      .then(({ data, error: e }: any) => {
        const row = Array.isArray(data) ? data[0] : data;
        if (e || !row) { setError("Termo não encontrado"); setLoading(false); return; }
        if (row.status === "signed") setSigned(true);
        setTerm(row);
        setLoading(false);
      });
  }, [token]);

  const getPos = (e: React.TouchEvent | React.MouseEvent, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    if ("touches" in e) return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    return { x: (e as React.MouseEvent).clientX - rect.left, y: (e as React.MouseEvent).clientY - rect.top };
  };

  const startDraw = (e: React.TouchEvent | React.MouseEvent, canvas: HTMLCanvasElement, setDrawing: (b: boolean) => void) => {
    e.preventDefault();
    setDrawing(true);
    const ctx = canvas.getContext("2d")!;
    const pos = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const draw = (e: React.TouchEvent | React.MouseEvent, canvas: HTMLCanvasElement, drawing: boolean) => {
    if (!drawing) return;
    e.preventDefault();
    const ctx = canvas.getContext("2d")!;
    const pos = getPos(e, canvas);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = green;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  };

  const endDraw = (setDrawing: (b: boolean) => void, setHas: (b: boolean) => void) => {
    setDrawing(false);
    setHas(true);
  };

  const clearCanvas = (canvas: HTMLCanvasElement, setHas: (b: boolean) => void) => {
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHas(false);
  };

  const initCanvas = (canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpr, dpr);
  };

  useEffect(() => {
    if (term && !signed) {
      setTimeout(() => {
        initCanvas(sigCanvasRef.current);
        initCanvas(rubCanvasRef.current);
      }, 100);
    }
  }, [term, signed]);

  const handleSign = async () => {
    if (!hasSig || !hasRub) return;
    setSigning(true);
    try {
      const sigData = sigCanvasRef.current!.toDataURL("image/png");
      const rubData = rubCanvasRef.current!.toDataURL("image/png");
      // Assinatura gravada por função no servidor (o visitante não tem acesso
      // de escrita à tabela — evita adulteração de outros termos).
      const { data, error: e } = await (supabase.rpc as any)("sign_key_delivery", {
        p_token: token,
        p_signature: sigData,
        p_rubric: rubData,
        p_user_agent: navigator.userAgent,
      });
      if (e) throw e;
      if (data && data.ok === false) {
        throw new Error(data.error === "already_signed" ? "Este termo já foi assinado." : "Não foi possível assinar.");
      }
      setSigned(true);
    } catch (e: any) {
      setError(e.message || "Erro ao assinar");
    } finally {
      setSigning(false);
    }
  };

  const formatDate = (d: string) => {
    try { return new Date(d + "T12:00:00").toLocaleDateString("pt-BR"); } catch { return d; }
  };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: PL.bg, gap: 16 }}>
      <div style={{ width: 40, height: 40, borderRadius: "50%", border: `3px solid ${green}`, borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
      <p style={{ fontFamily: sans, fontSize: 13, color: PL.textMuted }}>Carregando termo…</p>
    </div>
  );

  // ── Error ──────────────────────────────────────────────────────────────────
  if (error && !term) return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: PL.bg, padding: "24px" }}>
      <div style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 24, padding: "40px 32px", textAlign: "center", maxWidth: 360, width: "100%" }}>
        <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#FEF2F2", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
          <AlertTriangle size={24} style={{ color: "#DC2626" }} />
        </div>
        <h2 style={{ fontFamily: serif, fontSize: 20, fontWeight: 700, color: PL.text, marginBottom: 8 }}>Termo não encontrado</h2>
        <p style={{ fontFamily: sans, fontSize: 14, color: PL.textMuted }}>{error}</p>
      </div>
    </div>
  );

  // ── Signed ─────────────────────────────────────────────────────────────────
  if (signed) return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: PL.bg, padding: "24px" }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 26 }}
        style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 24, padding: "48px 32px", textAlign: "center", maxWidth: 380, width: "100%" }}
      >
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 16, delay: 0.2 }}
          style={{ width: 80, height: 80, borderRadius: "50%", background: `${green}18`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 24px" }}
        >
          <CheckCircle size={36} style={{ color: green }} />
        </motion.div>
        <h1 style={{ fontFamily: serif, fontSize: 24, fontWeight: 700, color: PL.text, marginBottom: 10 }}>Termo Assinado!</h1>
        <p style={{ fontFamily: sans, fontSize: 14, color: PL.textMuted, lineHeight: 1.65 }}>
          O Termo de Entrega de Chaves foi assinado com sucesso.<br />Tenha um ótimo evento no Espaço Lamoniê! 🎉
        </p>
        <div style={{ marginTop: 28, paddingTop: 20, borderTop: `1px solid ${PL.border}` }}>
          <p style={{ fontFamily: serif, fontSize: 15, fontWeight: 600, color: green }}>Espaço Lamoniê</p>
          <p style={{ fontFamily: sans, fontSize: 12, color: PL.textLight, marginTop: 4 }}>Abraçando sonhos, transformando momentos</p>
        </div>
      </motion.div>
    </div>
  );

  // ── Main form ──────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: "100dvh", background: PL.bg, fontFamily: sans }}>
      {/* Brand accent bar */}
      <div style={{ height: 3, background: `linear-gradient(90deg, ${green} 0%, ${greenLight} 50%, ${green} 100%)` }} />

      {/* Header */}
      <div style={{ background: `linear-gradient(155deg, ${green} 0%, #163728 100%)`, padding: "28px 24px", textAlign: "center", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: -40, right: -40, width: 180, height: 180, borderRadius: "50%", background: "rgba(255,255,255,0.04)" }} />
        <div style={{ position: "absolute", bottom: -30, left: -30, width: 120, height: 120, borderRadius: "50%", background: `${gold}14` }} />
        <div style={{ position: "relative", zIndex: 1 }}>
          <div style={{ width: 48, height: 48, borderRadius: 14, background: "rgba(255,255,255,0.12)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
            <Key size={22} style={{ color: gold }} />
          </div>
          <h1 style={{ fontFamily: serif, fontSize: 20, fontWeight: 700, color: "#fff", margin: "0 0 6px" }}>
            Termo de Entrega de Chaves
          </h1>
          <p style={{ fontFamily: sans, fontSize: 12, color: "rgba(255,255,255,0.55)", margin: 0 }}>Espaço Lamoniê</p>
        </div>
      </div>

      <div style={{ maxWidth: 520, margin: "0 auto", padding: "24px 20px 48px" }}>

        {/* Term document */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 28 }}
          style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 20, padding: "24px", marginBottom: 20 }}
        >
          <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight, textAlign: "center", marginBottom: 20 }}>
            Termo de Entrega de Chaves e Responsabilidade
          </p>

          <div style={{ fontSize: 14, lineHeight: 1.75, color: PL.text }}>
            <p style={{ marginBottom: 14 }}>
              Eu, <strong>{term.client_name}</strong>
              {term.client_cpf && <>, {docLabel(term.client_cpf)} <strong>{formatDoc(term.client_cpf)}</strong></>}
              , declaro que recebi as chaves do <strong>Espaço Lamoniê</strong> referente ao evento do dia{" "}
              <strong>{formatDate(term.event_date)}</strong>, com horário contratado de{" "}
              <strong>{term.event_time || "conforme contrato"}</strong>.
            </p>

            <p style={{ marginBottom: 12, color: PL.textMuted }}>Declaro estar ciente e de acordo com as seguintes regras:</p>

            <ol style={{ paddingLeft: 20, color: PL.textMuted, marginBottom: 16 }}>
              {[
                "A entrega e a retirada de todos os itens (decoração, mobiliário, buffet, brinquedos, equipamentos e demais materiais) devem ocorrer no mesmo dia do evento, dentro do horário contratado.",
                "O horário contratado deve ser respeitado rigorosamente; ultrapassá-lo poderá gerar penalidades e cobrança adicional.",
                "O espaço deve ser devolvido limpo e organizado, exatamente como foi entregue. A não realização da limpeza implicará cobrança da taxa prevista em contrato.",
                "É proibido o uso de caixas de som externas, DJs, bandas e equipamentos profissionais — permitido apenas o som ambiente já instalado, respeitando os limites legais de ruído.",
                "É proibida a prática de esportes, o uso de garrafas de vidro, e a entrada de veículos, motos ou carros de som na área do evento.",
                "A piscina é de uso recreativo e NÃO possui salva-vidas; crianças e adolescentes devem ficar sob supervisão constante de um adulto. O Espaço Lamoniê não se responsabiliza por acidentes.",
                "O número de convidados contratado deve ser respeitado; o excesso autoriza a interrupção do evento e/ou cobrança adicional.",
                "O contratante é responsável pela conservação do espaço e por qualquer dano causado por si ou por seus convidados durante o uso.",
                "O descumprimento de qualquer regra poderá resultar no encerramento imediato do evento.",
              ].map((item, i) => (
                <li key={i} style={{ marginBottom: 8, paddingLeft: 4 }}>{item}</li>
              ))}
            </ol>

            {/* VISTORIA — condição do espaço na entrega */}
            <div style={{ background: "#F5EFDF", borderRadius: 12, padding: 14, marginBottom: 16 }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: green, marginBottom: 4 }}>Vistoria de entrega</p>
              <p style={{ fontSize: 13, color: PL.textMuted, lineHeight: 1.6, margin: 0 }}>
                Declaro que <strong>vistoriei e recebi o espaço limpo, organizado e em perfeitas condições de uso</strong>, incluindo mobiliário, equipamentos e áreas comuns, e me comprometo a devolvê-lo da mesma forma ao final do evento, no mesmo dia, dentro do horário contratado.
              </p>
            </div>
          </div>

          <div style={{ borderTop: `1px solid ${PL.border}`, marginTop: 18, paddingTop: 14 }}>
            <p style={{ fontSize: 12, color: PL.textMuted }}>
              Data e horário da entrega:{" "}
              <strong style={{ color: PL.text }}>
                {new Date().toLocaleDateString("pt-BR")} às {new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </strong>
            </p>
          </div>
        </motion.div>

        {/* Signature canvas */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 28, delay: 0.08 }}
          style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 20, padding: "20px", marginBottom: 16 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: PL.text, margin: 0 }}>✍️ Assinatura do Cliente</p>
            {hasSig && (
              <button onClick={() => clearCanvas(sigCanvasRef.current!, setHasSig)}
                style={{ fontSize: 12, color: "#DC2626", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>
                Limpar
              </button>
            )}
          </div>
          <div style={{
            borderRadius: 12,
            border: `2px dashed ${hasSig ? green : PL.border}`,
            background: hasSig ? `${green}06` : PL.bg,
            overflow: "hidden",
            touchAction: "none",
            transition: "border-color 0.2s, background 0.2s",
          }}>
            <canvas
              ref={sigCanvasRef}
              className="w-full cursor-crosshair"
              style={{ height: 150, display: "block" }}
              onMouseDown={e => startDraw(e, sigCanvasRef.current!, setSigDrawing)}
              onMouseMove={e => draw(e, sigCanvasRef.current!, sigDrawing)}
              onMouseUp={() => endDraw(setSigDrawing, setHasSig)}
              onMouseLeave={() => endDraw(setSigDrawing, setHasSig)}
              onTouchStart={e => startDraw(e, sigCanvasRef.current!, setSigDrawing)}
              onTouchMove={e => draw(e, sigCanvasRef.current!, sigDrawing)}
              onTouchEnd={() => endDraw(setSigDrawing, setHasSig)}
            />
          </div>
          {!hasSig && <p style={{ fontSize: 12, color: PL.textLight, textAlign: "center", marginTop: 8 }}>Desenhe sua assinatura acima</p>}
        </motion.div>

        {/* Rubric canvas */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 28, delay: 0.14 }}
          style={{ background: PL.white, border: `1px solid ${PL.border}`, borderRadius: 20, padding: "20px", marginBottom: 24 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: PL.text, margin: 0 }}>📝 Rubrica</p>
            {hasRub && (
              <button onClick={() => clearCanvas(rubCanvasRef.current!, setHasRub)}
                style={{ fontSize: 12, color: "#DC2626", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>
                Limpar
              </button>
            )}
          </div>
          <div style={{
            borderRadius: 12,
            border: `2px dashed ${hasRub ? green : PL.border}`,
            background: hasRub ? `${green}06` : PL.bg,
            overflow: "hidden",
            touchAction: "none",
            transition: "border-color 0.2s, background 0.2s",
          }}>
            <canvas
              ref={rubCanvasRef}
              className="w-full cursor-crosshair"
              style={{ height: 100, display: "block" }}
              onMouseDown={e => startDraw(e, rubCanvasRef.current!, setRubDrawing)}
              onMouseMove={e => draw(e, rubCanvasRef.current!, rubDrawing)}
              onMouseUp={() => endDraw(setRubDrawing, setHasRub)}
              onMouseLeave={() => endDraw(setRubDrawing, setHasRub)}
              onTouchStart={e => startDraw(e, rubCanvasRef.current!, setRubDrawing)}
              onTouchMove={e => draw(e, rubCanvasRef.current!, rubDrawing)}
              onTouchEnd={() => endDraw(setRubDrawing, setHasRub)}
            />
          </div>
          {!hasRub && <p style={{ fontSize: 12, color: PL.textLight, textAlign: "center", marginTop: 8 }}>Desenhe sua rubrica acima</p>}
        </motion.div>

        {error && (
          <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 12, padding: "12px 16px", marginBottom: 16, fontSize: 13, color: "#DC2626" }}>
            {error}
          </div>
        )}

        {/* Submit */}
        <motion.button
          onClick={handleSign}
          disabled={!hasSig || !hasRub || signing}
          whileHover={hasSig && hasRub && !signing ? { scale: 1.02, boxShadow: `0 8px 24px ${green}40` } : {}}
          whileTap={hasSig && hasRub && !signing ? { scale: 0.98 } : {}}
          style={{
            width: "100%",
            height: 54,
            borderRadius: 16,
            border: "none",
            background: hasSig && hasRub && !signing
              ? `linear-gradient(135deg, ${green} 0%, ${greenLight} 100%)`
              : PL.border,
            color: hasSig && hasRub && !signing ? "#fff" : PL.textLight,
            fontSize: 15,
            fontWeight: 700,
            fontFamily: sans,
            cursor: hasSig && hasRub && !signing ? "pointer" : "not-allowed",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            boxShadow: hasSig && hasRub && !signing ? `0 4px 16px ${green}40` : "none",
            transition: "background 0.2s, box-shadow 0.2s, color 0.2s",
          }}
        >
          {signing
            ? <><Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} /> Assinando…</>
            : <><CheckCircle size={18} /> Confirmar Assinatura</>
          }
        </motion.button>

        <p style={{ fontSize: 11, textAlign: "center", color: PL.textLight, marginTop: 14 }}>
          Ao assinar, você confirma estar de acordo com todos os termos acima.
        </p>
      </div>
    </div>
  );
}
