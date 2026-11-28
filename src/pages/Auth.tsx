import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import logo from "@/assets/logo.png";
import { Lock, Mail, ArrowRight, Loader2, Eye, EyeOff } from "lucide-react";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import { motion } from "framer-motion";

const green = "#1F4D3A";
const greenLight = "#2D7A50";
const gold = "#C9A84C";
const serif = "'Playfair Display', serif";
const sans = "'Poppins', sans-serif";

function BrandInput({
  id, type, placeholder, value, onChange, required, icon, right, autoComplete,
}: {
  id: string; type: string; placeholder: string; value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean; icon?: React.ReactNode; right?: React.ReactNode; autoComplete?: string;
}) {
  return (
    <div className="relative">
      {icon && (
        <span className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "#9CA3AF" }}>
          {icon}
        </span>
      )}
      <input
        id={id}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        autoComplete={autoComplete}
        style={{
          width: "100%",
          height: "48px",
          paddingLeft: icon ? "44px" : "16px",
          paddingRight: right ? "44px" : "16px",
          borderRadius: "12px",
          border: "1.5px solid #E5E7EB",
          background: "#FAFAFA",
          fontSize: "14px",
          fontFamily: sans,
          color: "#111827",
          outline: "none",
          transition: "border-color 0.2s",
        }}
        onFocus={e => (e.target.style.borderColor = greenLight)}
        onBlur={e => (e.target.style.borderColor = "#E5E7EB")}
      />
      {right && (
        <span className="absolute right-4 top-1/2 -translate-y-1/2">
          {right}
        </span>
      )}
    </div>
  );
}

export default function Auth() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      navigate("/admin");
    } catch (error: any) {
      toast({ title: "Erro ao entrar", description: getSafeErrorMessage(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) { toast({ title: "Informe o e-mail", variant: "destructive" }); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/admin/reset-password`,
      });
      if (error) throw error;
      setResetSent(true);
    } catch (error: any) {
      toast({ title: "Erro", description: getSafeErrorMessage(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", minHeight: "100dvh", fontFamily: sans }}>
      {/* ── Left brand panel ─────────────────────────────────────── */}
      <div
        className="hidden lg:flex flex-col items-center justify-center relative overflow-hidden"
        style={{
          width: "480px",
          flexShrink: 0,
          background: `linear-gradient(155deg, ${green} 0%, #163728 60%, #0F2A1E 100%)`,
        }}
      >
        {/* Decorative orbs */}
        <div style={{ position: "absolute", top: -80, left: -80, width: 320, height: 320, borderRadius: "50%", background: "rgba(255,255,255,0.03)" }} />
        <div style={{ position: "absolute", bottom: -100, right: -60, width: 380, height: 380, borderRadius: "50%", background: "rgba(255,255,255,0.025)" }} />
        <div style={{ position: "absolute", top: "35%", right: 24, width: 140, height: 140, borderRadius: "50%", background: `${gold}14` }} />
        <div style={{ position: "absolute", bottom: "28%", left: 24, width: 100, height: 100, borderRadius: "50%", background: `${gold}18`, filter: "blur(24px)" }} />

        <motion.div
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: "easeOut" }}
          style={{ position: "relative", zIndex: 10, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "0 48px" }}
        >
          {/* Logo */}
          <div style={{ position: "relative", marginBottom: 32 }}>
            <img
              src={logo}
              alt="Espaço Lamoniê"
              style={{
                width: 112, height: 112, borderRadius: "50%", objectFit: "cover",
                boxShadow: `0 0 0 3px ${gold}55, 0 0 0 6px ${gold}18, 0 24px 48px rgba(0,0,0,0.35)`,
              }}
            />
            <span style={{
              position: "absolute", inset: 0, borderRadius: "50%",
              background: `${gold}12`, animation: "ping 3s cubic-bezier(0,0,0.2,1) infinite",
            }} />
          </div>

          <h1 style={{ fontFamily: serif, fontSize: 32, fontWeight: 700, color: "#FFFFFF", letterSpacing: "-0.5px", lineHeight: 1.2, margin: 0 }}>
            Espaço Lamoniê
          </h1>
          <p style={{ marginTop: 12, color: "rgba(255,255,255,0.5)", fontSize: 13, lineHeight: 1.7, maxWidth: 240 }}>
            Gestão inteligente do seu espaço de eventos
          </p>

          {/* Divider */}
          <div style={{ marginTop: 36, display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ height: 1, width: 40, background: "linear-gradient(to right, transparent, rgba(255,255,255,0.2))" }} />
            <span style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", letterSpacing: "0.2em", textTransform: "uppercase" }}>CRM Profissional</span>
            <div style={{ height: 1, width: 40, background: "linear-gradient(to left, transparent, rgba(255,255,255,0.2))" }} />
          </div>

          {/* Stats */}
          <div style={{ marginTop: 44, display: "flex", gap: 48 }}>
            {[
              { label: "Contratos", value: "62+" },
              { label: "Eventos", value: "15" },
            ].map(s => (
              <div key={s.label} style={{ textAlign: "center" }}>
                <div style={{ fontFamily: serif, fontSize: 28, fontWeight: 700, color: "rgba(255,255,255,0.92)" }}>{s.value}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.30)", letterSpacing: "0.18em", textTransform: "uppercase", marginTop: 4 }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Gold accent bar */}
          <div style={{ marginTop: 52, width: 48, height: 3, borderRadius: 99, background: `linear-gradient(90deg, ${gold}, #E8C26A)` }} />
        </motion.div>
      </div>

      {/* ── Right form panel ─────────────────────────────────────── */}
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", background: "#FAF8F4", padding: "48px 24px" }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          style={{ width: "100%", maxWidth: 400 }}
        >
          {/* Mobile logo */}
          <div className="lg:hidden" style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 40 }}>
            <img src={logo} alt="Espaço Lamoniê" style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover", border: `2px solid ${gold}55`, marginBottom: 12 }} />
            <h1 style={{ fontFamily: serif, fontSize: 20, fontWeight: 700, color: "#111827", margin: 0 }}>Espaço Lamoniê</h1>
          </div>

          {resetSent ? (
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} style={{ textAlign: "center", padding: "32px 0" }}>
              <div style={{ width: 56, height: 56, borderRadius: "50%", background: `${green}18`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
                <Mail size={24} style={{ color: green }} />
              </div>
              <h2 style={{ fontFamily: serif, fontSize: 22, fontWeight: 700, color: "#111827", marginBottom: 8 }}>E-mail enviado</h2>
              <p style={{ color: "#6B7280", fontSize: 14, lineHeight: 1.65, marginBottom: 24 }}>
                Verifique sua caixa de entrada e clique no link para redefinir sua senha.
              </p>
              <button onClick={() => { setResetMode(false); setResetSent(false); }}
                style={{ fontSize: 14, color: green, fontWeight: 600, background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>
                Voltar ao login
              </button>
            </motion.div>
          ) : resetMode ? (
            <>
              <div style={{ marginBottom: 32 }}>
                <h2 style={{ fontFamily: serif, fontSize: 26, fontWeight: 700, color: "#111827", margin: "0 0 6px" }}>Redefinir senha</h2>
                <p style={{ color: "#6B7280", fontSize: 14, margin: 0 }}>Enviaremos um link para seu e-mail.</p>
              </div>
              <form onSubmit={handleReset} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label htmlFor="reset-email" style={{ fontSize: 11, fontWeight: 600, color: "#9CA3AF", letterSpacing: "0.1em", textTransform: "uppercase" }}>E-mail</label>
                  <BrandInput id="reset-email" type="email" placeholder="seu@email.com" value={email} onChange={e => setEmail(e.target.value)} required icon={<Mail size={16} />} />
                </div>
                <motion.button
                  type="submit"
                  disabled={loading}
                  whileHover={!loading ? { scale: 1.02 } : {}}
                  whileTap={!loading ? { scale: 0.98 } : {}}
                  style={{
                    width: "100%", height: 48, borderRadius: 14, border: "none", cursor: loading ? "not-allowed" : "pointer",
                    background: loading ? "#9CA3AF" : `linear-gradient(135deg, ${green} 0%, ${greenLight} 100%)`,
                    color: "#fff", fontSize: 14, fontWeight: 600, fontFamily: sans,
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                    boxShadow: loading ? "none" : `0 4px 16px ${green}40`,
                  }}
                >
                  {loading ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : <ArrowRight size={16} />}
                  {loading ? "Enviando..." : "Enviar link"}
                </motion.button>
              </form>
              <button onClick={() => setResetMode(false)}
                style={{ width: "100%", textAlign: "center", fontSize: 13, color: "#9CA3AF", background: "none", border: "none", cursor: "pointer", marginTop: 24 }}>
                ← Voltar ao login
              </button>
            </>
          ) : (
            <>
              <div style={{ marginBottom: 32 }}>
                <h2 style={{ fontFamily: serif, fontSize: 26, fontWeight: 700, color: "#111827", margin: "0 0 6px" }}>Bem-vindo de volta</h2>
                <p style={{ color: "#6B7280", fontSize: 14, margin: 0 }}>Entre na sua conta para continuar</p>
              </div>

              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label htmlFor="email" style={{ fontSize: 11, fontWeight: 600, color: "#9CA3AF", letterSpacing: "0.1em", textTransform: "uppercase" }}>E-mail</label>
                  <BrandInput id="email" type="email" placeholder="seu@email.com" value={email} onChange={e => setEmail(e.target.value)} required icon={<Mail size={16} />} autoComplete="email" />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <label htmlFor="password" style={{ fontSize: 11, fontWeight: 600, color: "#9CA3AF", letterSpacing: "0.1em", textTransform: "uppercase" }}>Senha</label>
                    <button type="button" onClick={() => setResetMode(true)}
                      style={{ fontSize: 12, color: green, fontWeight: 600, background: "none", border: "none", cursor: "pointer" }}>
                      Esqueci a senha
                    </button>
                  </div>
                  <BrandInput
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    icon={<Lock size={16} />}
                    autoComplete="current-password"
                    right={
                      <button type="button" onClick={() => setShowPassword(v => !v)}
                        style={{ background: "none", border: "none", cursor: "pointer", color: "#9CA3AF", display: "flex", padding: 0 }}>
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    }
                  />
                </div>

                <motion.button
                  type="submit"
                  disabled={loading}
                  whileHover={!loading ? { scale: 1.02, boxShadow: `0 8px 24px ${green}50` } : {}}
                  whileTap={!loading ? { scale: 0.98 } : {}}
                  style={{
                    width: "100%", height: 48, borderRadius: 14, border: "none", cursor: loading ? "not-allowed" : "pointer",
                    background: loading ? "#9CA3AF" : `linear-gradient(135deg, ${green} 0%, ${greenLight} 100%)`,
                    color: "#fff", fontSize: 14, fontWeight: 600, fontFamily: sans,
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4,
                    boxShadow: `0 4px 16px ${green}40`,
                    transition: "background 0.2s, box-shadow 0.2s",
                  }}
                >
                  {loading ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : <ArrowRight size={16} />}
                  {loading ? "Aguarde..." : "Entrar"}
                </motion.button>
              </form>
            </>
          )}

          <p style={{ textAlign: "center", fontSize: 11, color: "#D1D5DB", marginTop: 40 }}>
            Espaço Lamoniê © {new Date().getFullYear()}
          </p>
        </motion.div>
      </div>
    </div>
  );
}
