import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Ticket, Plus, Trash2, Loader2, Power, Users, Copy, Pencil, Eye, X,
  MessageCircle, TrendingUp, Wallet, Award, Instagram, Info, Link2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getAuthUser } from "@/lib/authUser";

/* ============================ Tipos ============================ */
type RewardTier = { contracts: number; credit: number };
type Coupon = {
  id: string;
  code: string;
  referrer_name: string | null;
  referrer_type: "influenciador" | "cliente" | "parceiro" | "outro";
  referrer_instagram: string | null;
  referrer_whatsapp: string | null;
  discount_type: "percent" | "fixed";
  discount_value: number;
  reward_type: "percent_contract" | "fixed" | "tiered";
  reward_value: number;
  reward_base: "final" | "original";
  reward_tiers: RewardTier[];
  credit_validity_days: number;
  max_credit_usage_percent: number;
  usage_limit: number | null;
  description: string | null;
  internal_notes: string | null;
  notes: string | null;
  active: boolean;
  expires_at: string | null;
  public_token: string | null;
  times_used: number;
  created_at: string;
};
type Credit = { id: string; coupon_id: string | null; credit_amount: number; used_amount: number; status: string; expires_at: string | null; source_contract_id: string | null; };
type ContractLite = { id: string; coupon_code: string | null; total_value: number; discount_value: number; status: string; payment_status: string; client_id: string | null; };

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const emptyForm = {
  code: "", referrer_name: "", referrer_type: "cliente" as Coupon["referrer_type"],
  referrer_instagram: "", referrer_whatsapp: "",
  discount_type: "percent" as Coupon["discount_type"], discount_value: "5",
  reward_type: "percent_contract" as Coupon["reward_type"], reward_value: "10", reward_base: "final" as Coupon["reward_base"],
  reward_tiers: [{ contracts: 1, credit: 50 }, { contracts: 2, credit: 120 }, { contracts: 3, credit: 200 }, { contracts: 5, credit: 350 }] as RewardTier[],
  credit_validity_days: "180", max_credit_usage_percent: "50", usage_limit: "",
  description: "", internal_notes: "", notes: "",
  expires_at: "",
};

const REFERRER_TYPES: { v: Coupon["referrer_type"]; label: string }[] = [
  { v: "influenciador", label: "Influenciador" }, { v: "cliente", label: "Cliente" },
  { v: "parceiro", label: "Parceiro" }, { v: "outro", label: "Outro" },
];

const codeOk = (c: string) => /^[A-Z0-9_-]+$/.test(c);

export default function Coupons() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [credits, setCredits] = useState<Credit[]>([]);
  const [contracts, setContracts] = useState<ContractLite[]>([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const set = (k: keyof typeof form, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const load = async () => {
    setLoading(true);
    const [cp, cr, ct] = await Promise.all([
      (supabase.from("coupons" as any) as any).select("*").order("created_at", { ascending: false }),
      (supabase.from("referrer_credits" as any) as any).select("id, coupon_id, credit_amount, used_amount, status, expires_at, source_contract_id"),
      (supabase.from("contracts" as any) as any).select("id, coupon_code, total_value, discount_value, status, payment_status, client_id").not("coupon_code", "is", null),
    ]);
    setCoupons((cp.data as Coupon[])?.map((c) => ({ ...c, reward_tiers: Array.isArray(c.reward_tiers) ? c.reward_tiers : [] })) || []);
    setCredits((cr.data as Credit[]) || []);
    setContracts((ct.data as ContractLite[]) || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  /* ---------------- métricas por cupom ---------------- */
  const metricsByCoupon = useMemo(() => {
    const m: Record<string, { closed: number; revenue: number; discountGiven: number; creditTotal: number; creditUsed: number; creditAvail: number }> = {};
    for (const c of coupons) {
      const cts = contracts.filter((x) => (x.coupon_code || "").toUpperCase() === c.code.toUpperCase());
      const closed = cts.filter((x) => ["signed", "confirmed"].includes(x.status) || ["deposit_paid", "paid_full"].includes(x.payment_status));
      const crs = credits.filter((x) => x.coupon_id === c.id);
      const now = Date.now();
      const creditTotal = crs.reduce((s, x) => s + Number(x.credit_amount), 0);
      const creditUsed = crs.reduce((s, x) => s + Number(x.used_amount), 0);
      const creditAvail = crs
        .filter((x) => x.status !== "canceled" && x.status !== "expired" && (!x.expires_at || new Date(x.expires_at).getTime() > now))
        .reduce((s, x) => s + Math.max(0, Number(x.credit_amount) - Number(x.used_amount)), 0);
      m[c.id] = {
        closed: closed.length,
        revenue: closed.reduce((s, x) => s + Number(x.total_value), 0),
        discountGiven: cts.reduce((s, x) => s + Number(x.discount_value || 0), 0),
        creditTotal, creditUsed, creditAvail,
      };
    }
    return m;
  }, [coupons, contracts, credits]);

  const isExpired = (c: Coupon) => !!c.expires_at && new Date(c.expires_at).getTime() < Date.now();
  const statusOf = (c: Coupon) => (isExpired(c) ? "Expirado" : c.active ? "Ativo" : "Inativo");

  /* ---------------- dashboard ---------------- */
  const dash = useMemo(() => {
    const ativos = coupons.filter((c) => c.active && !isExpired(c)).length;
    let closed = 0, revenue = 0, creditPending = 0;
    let best: { code: string; revenue: number } | null = null;
    for (const c of coupons) {
      const mm = metricsByCoupon[c.id];
      if (!mm) continue;
      closed += mm.closed; revenue += mm.revenue; creditPending += mm.creditAvail;
      if (!best || mm.revenue > best.revenue) best = { code: c.code, revenue: mm.revenue };
    }
    const leads = contracts.length; // contratos/leads que usaram cupom
    return { ativos, closed, revenue, creditPending, best, leads };
  }, [coupons, metricsByCoupon, contracts]);

  /* ---------------- helpers de rótulo ---------------- */
  const discountLabel = (c: Pick<Coupon, "discount_type" | "discount_value">) =>
    c.discount_type === "percent" ? `${c.discount_value}%` : fmt(c.discount_value);
  const rewardLabel = (c: Pick<Coupon, "reward_type" | "reward_value">) =>
    c.reward_type === "percent_contract" ? `${c.reward_value}%` : c.reward_type === "fixed" ? fmt(c.reward_value) : "por metas";

  /* ---------------- criar / editar ---------------- */
  const openNew = () => { setForm({ ...emptyForm }); setEditingId(null); setShowForm(true); };
  const openEdit = (c: Coupon) => {
    setEditingId(c.id);
    setForm({
      code: c.code, referrer_name: c.referrer_name || "", referrer_type: c.referrer_type,
      referrer_instagram: c.referrer_instagram || "", referrer_whatsapp: c.referrer_whatsapp || "",
      discount_type: c.discount_type, discount_value: String(c.discount_value),
      reward_type: c.reward_type, reward_value: String(c.reward_value), reward_base: c.reward_base,
      reward_tiers: c.reward_tiers?.length ? c.reward_tiers : emptyForm.reward_tiers,
      credit_validity_days: String(c.credit_validity_days), max_credit_usage_percent: String(c.max_credit_usage_percent),
      usage_limit: c.usage_limit != null ? String(c.usage_limit) : "",
      description: c.description || "", internal_notes: c.internal_notes || "", notes: c.notes || "",
      expires_at: c.expires_at ? c.expires_at.slice(0, 10) : "",
    });
    setShowForm(true);
  };

  const save = async () => {
    const code = form.code.trim().toUpperCase();
    if (!code) { toast.error("Informe o código do cupom"); return; }
    if (!codeOk(code)) { toast.error("Código: use apenas letras, números, hífen e underline"); return; }
    const disc = parseFloat(form.discount_value.replace(",", "."));
    const rew = parseFloat(form.reward_value.replace(",", "."));
    if (!disc || disc <= 0) { toast.error("Informe o desconto do cliente"); return; }
    if (form.discount_type === "percent" && disc > 100) { toast.error("Desconto percentual não pode passar de 100%"); return; }
    if (form.discount_type === "percent" && disc > 10 && !confirm("Desconto acima de 10%. Confirmar?")) return;
    if (form.reward_type !== "tiered") {
      if (!rew || rew <= 0) { toast.error("Informe a recompensa do indicador"); return; }
      if (form.reward_type === "percent_contract" && rew > 100) { toast.error("Recompensa percentual inválida"); return; }
      if (form.reward_type === "percent_contract" && rew > 20 && !confirm("Recompensa acima de 20%. Confirmar?")) return;
    }
    setSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      const payload: any = {
        code, referrer_name: form.referrer_name.trim() || null, referrer_type: form.referrer_type,
        referrer_instagram: form.referrer_instagram.trim() || null, referrer_whatsapp: form.referrer_whatsapp.trim() || null,
        discount_type: form.discount_type, discount_value: disc,
        reward_type: form.reward_type, reward_value: form.reward_type === "tiered" ? 0 : rew, reward_base: form.reward_base,
        reward_tiers: form.reward_type === "tiered" ? form.reward_tiers.filter((t) => t.contracts > 0 && t.credit >= 0) : [],
        credit_validity_days: parseInt(form.credit_validity_days) || 180,
        max_credit_usage_percent: parseInt(form.max_credit_usage_percent) || 50,
        usage_limit: form.usage_limit ? parseInt(form.usage_limit) : null,
        description: form.description.trim() || null, internal_notes: form.internal_notes.trim() || null, notes: form.notes.trim() || null,
        expires_at: form.expires_at ? new Date(form.expires_at + "T23:59:59").toISOString() : null,
      };
      if (editingId) {
        const old = coupons.find((c) => c.id === editingId);
        const { error } = await (supabase.from("coupons" as any) as any).update(payload).eq("id", editingId);
        if (error) throw error;
        await (supabase.from("referral_coupon_logs" as any) as any).insert({ user_id: user?.id, coupon_id: editingId, action: "updated", old_data: old as any, new_data: payload });
        toast.success("Cupom atualizado!");
      } else {
        const { data, error } = await (supabase.from("coupons" as any) as any).insert({ ...payload, user_id: user?.id }).select("id").single();
        if (error) throw error;
        await (supabase.from("referral_coupon_logs" as any) as any).insert({ user_id: user?.id, coupon_id: data?.id, action: "created", new_data: payload });
        toast.success("Cupom criado!");
      }
      setShowForm(false); setEditingId(null); setForm({ ...emptyForm });
      await load();
    } catch (e: any) {
      toast.error(e?.code === "23505" ? "Já existe um cupom com esse código" : "Erro ao salvar cupom");
    } finally { setSaving(false); }
  };

  const toggle = async (c: Coupon) => {
    await (supabase.from("coupons" as any) as any).update({ active: !c.active }).eq("id", c.id);
    setCoupons((prev) => prev.map((x) => (x.id === c.id ? { ...x, active: !x.active } : x)));
  };

  const remove = async (c: Coupon) => {
    const used = (metricsByCoupon[c.id]?.closed || 0) > 0 || c.times_used > 0 || contracts.some((x) => (x.coupon_code || "").toUpperCase() === c.code.toUpperCase());
    if (used) { toast.error("Cupom já usado — não pode excluir. Inative-o."); return; }
    if (!confirm(`Excluir o cupom ${c.code}?`)) return;
    await (supabase.from("coupons" as any) as any).delete().eq("id", c.id);
    setCoupons((prev) => prev.filter((x) => x.id !== c.id));
    toast.success("Cupom excluído");
  };

  const copyText = (t: string, msg: string) => { navigator.clipboard.writeText(t); toast.success(msg); };
  const msgReferrer = (c: Coupon) =>
    `Oi, tudo bem? Seu cupom exclusivo do Espaço Lamoniê foi criado: ${c.code}.\nQuem fechar uma data usando esse cupom ganha ${discountLabel(c)} de desconto na locação.\nE você acumula ${rewardLabel(c)} em crédito para usar em uma futura locação no Espaço Lamoniê, válido somente após contrato fechado e sinal pago.\nO cupom deve ser informado antes do fechamento da data e está sujeito à disponibilidade da agenda.`;
  const msgCustomer = (c: Coupon) =>
    `Você pode usar o cupom ${c.code} para garantir ${discountLabel(c)} de desconto na locação do Espaço Lamoniê.\nO desconto é válido para novos contratos, mediante disponibilidade de agenda, e deve ser informado antes do fechamento da data.`;

  const detail = coupons.find((c) => c.id === detailId) || null;

  return (
    <div className="animate-fade-in space-y-6">
      {/* Hero */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-[26px] p-6 sm:p-7"
        style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 55%, #35896a 100%)", boxShadow: "0 14px 38px rgba(20,60,44,0.28)" }}>
        <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} />
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] mb-1.5" style={{ color: "rgba(255,255,255,0.72)" }}>Marketing</p>
            <h1 className="text-[26px] sm:text-[30px] font-black tracking-tight leading-none" style={{ color: "#fff", letterSpacing: "-0.03em" }}>Cupons & Indicações</h1>
            <p className="text-[13px] mt-2 font-medium" style={{ color: "rgba(255,255,255,0.85)" }}>Programa de indicação: desconto para o cliente e crédito para quem indica.</p>
          </div>
          <div className="shrink-0 w-14 h-14 rounded-2xl grid place-items-center" style={{ background: "rgba(255,255,255,0.16)" }}><Ticket size={26} color="#fff" /></div>
        </div>
      </motion.div>

      {/* Dashboard */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Cupons ativos", value: String(dash.ativos), icon: Ticket, bg: "var(--fc-primary-lt)", color: "var(--fc-primary)" },
          { label: "Contratos via cupom", value: String(dash.closed), sub: `${dash.leads} usos`, icon: TrendingUp, bg: "#eff6ff", color: "#2563eb" },
          { label: "Vendido via indicação", value: fmt(dash.revenue), icon: Wallet, bg: "#f0fdf4", color: "#16a34a" },
          { label: "Créditos a liberar", value: fmt(dash.creditPending), sub: dash.best ? `Melhor: ${dash.best.code}` : undefined, icon: Award, bg: "#fffaeb", color: "#d97706" },
        ].map((s) => (
          <div key={s.label} className="rounded-[22px] border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: "var(--fc-text-400)" }}>{s.label}</span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: s.bg, color: s.color }}><s.icon size={16} /></span>
            </div>
            <p className="text-xl font-black tabular-nums" style={{ color: "var(--fc-text-900)" }}>{s.value}</p>
            {s.sub && <p className="text-[10px] mt-0.5" style={{ color: "var(--fc-text-400)" }}>{s.sub}</p>}
          </div>
        ))}
      </div>

      {/* Ação novo cupom */}
      <div className="flex justify-end">
        <Button onClick={openNew} className="gap-2 rounded-xl"><Plus size={16} /> Novo cupom</Button>
      </div>

      {/* Formulário (modal — mesmo padrão de Contratos/Visitas) */}
      <Dialog open={showForm} onOpenChange={(o) => { if (!o) { setShowForm(false); setEditingId(null); } }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-[16px] font-bold">{editingId ? "Editar cupom" : "Novo cupom"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-5">

          {/* Indicador */}
          <Section title="Indicador">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Código do cupom"><Input value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="EX: CAMILLA5" className="rounded-xl uppercase" /></Field>
              <Field label="Nome do indicador"><Input value={form.referrer_name} onChange={(e) => set("referrer_name", e.target.value)} placeholder="Nome" className="rounded-xl" /></Field>
              <Field label="Tipo do indicador">
                <div className="flex flex-wrap gap-1.5">
                  {REFERRER_TYPES.map((t) => (
                    <button key={t.v} type="button" onClick={() => set("referrer_type", t.v)} className="text-[12px] font-semibold px-3 h-9 rounded-full transition-all"
                      style={{ background: form.referrer_type === t.v ? "var(--fc-primary)" : "var(--fc-bg)", color: form.referrer_type === t.v ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{t.label}</button>
                  ))}
                </div>
              </Field>
              <Field label="Instagram do indicador"><Input value={form.referrer_instagram} onChange={(e) => set("referrer_instagram", e.target.value)} placeholder="@usuario" className="rounded-xl" /></Field>
              <Field label="WhatsApp do indicador"><Input value={form.referrer_whatsapp} onChange={(e) => set("referrer_whatsapp", e.target.value)} placeholder="(00) 00000-0000" className="rounded-xl" /></Field>
            </div>
          </Section>

          {/* Desconto do cliente */}
          <Section title="Desconto do cliente">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo">
                <div className="flex gap-2">
                  <Toggle on={form.discount_type === "percent"} onClick={() => set("discount_type", "percent")}>%</Toggle>
                  <Toggle on={form.discount_type === "fixed"} onClick={() => set("discount_type", "fixed")}>R$</Toggle>
                </div>
              </Field>
              <Field label="Valor" hint="Recomendado: 5% para campanhas de indicação.">
                <Input value={form.discount_value} onChange={(e) => set("discount_value", e.target.value)} inputMode="decimal" className="rounded-xl" />
              </Field>
            </div>
          </Section>

          {/* Recompensa do indicador */}
          <Section title="Recompensa do indicador">
            <div className="flex flex-wrap gap-1.5 mb-3">
              {[
                { v: "percent_contract", label: "% sobre contrato (crédito)" },
                { v: "fixed", label: "Valor fixo (crédito)" },
                { v: "tiered", label: "Plano por metas" },
              ].map((r) => (
                <button key={r.v} type="button" onClick={() => set("reward_type", r.v)} className="text-[12px] font-semibold px-3 h-9 rounded-full transition-all"
                  style={{ background: form.reward_type === r.v ? "var(--fc-primary)" : "var(--fc-bg)", color: form.reward_type === r.v ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{r.label}</button>
              ))}
            </div>

            {form.reward_type !== "tiered" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={form.reward_type === "percent_contract" ? "Percentual" : "Valor do crédito"} hint="Recomendado: 10% em crédito, liberado após contrato assinado e sinal pago.">
                  <Input value={form.reward_value} onChange={(e) => set("reward_value", e.target.value)} inputMode="decimal" className="rounded-xl" />
                </Field>
                {form.reward_type === "percent_contract" && (
                  <Field label="Base do cálculo">
                    <div className="flex gap-2">
                      <Toggle on={form.reward_base === "final"} onClick={() => set("reward_base", "final")}>Valor final</Toggle>
                      <Toggle on={form.reward_base === "original"} onClick={() => set("reward_base", "original")}>Valor original</Toggle>
                    </div>
                  </Field>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>Crédito acumulado conforme o nº de contratos fechados com o cupom.</p>
                {form.reward_tiers.map((t, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input type="number" min={1} value={t.contracts} onChange={(e) => { const v = [...form.reward_tiers]; v[i] = { ...v[i], contracts: parseInt(e.target.value) || 0 }; set("reward_tiers", v); }} className="rounded-xl w-24" />
                    <span className="text-[12px]" style={{ color: "var(--fc-text-500)" }}>contrato(s) →</span>
                    <Input type="number" min={0} value={t.credit} onChange={(e) => { const v = [...form.reward_tiers]; v[i] = { ...v[i], credit: parseFloat(e.target.value) || 0 }; set("reward_tiers", v); }} className="rounded-xl flex-1" placeholder="R$ crédito acumulado" />
                    <button type="button" onClick={() => set("reward_tiers", form.reward_tiers.filter((_, j) => j !== i))} className="h-9 w-9 grid place-items-center rounded-lg" style={{ background: "var(--fc-bg)", color: "var(--fc-pink)" }}><Trash2 size={15} /></button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="rounded-xl gap-1.5" onClick={() => set("reward_tiers", [...form.reward_tiers, { contracts: (form.reward_tiers.at(-1)?.contracts || 0) + 1, credit: 0 }])}><Plus size={14} /> Adicionar meta</Button>
              </div>
            )}
          </Section>

          {/* Validade e limites */}
          <Section title="Validade e limites">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Validade do cupom"><Input type="date" value={form.expires_at} onChange={(e) => set("expires_at", e.target.value)} className="rounded-xl" /></Field>
              <Field label="Limite de usos" hint="Vazio = ilimitado"><Input type="number" min={0} value={form.usage_limit} onChange={(e) => set("usage_limit", e.target.value)} className="rounded-xl" placeholder="ilimitado" /></Field>
              <Field label="Validade do crédito (dias)"><Input type="number" value={form.credit_validity_days} onChange={(e) => set("credit_validity_days", e.target.value)} className="rounded-xl" /></Field>
              <Field label="Uso máx. do crédito (%)" hint="Máx. do valor da locação futura"><Input type="number" value={form.max_credit_usage_percent} onChange={(e) => set("max_credit_usage_percent", e.target.value)} className="rounded-xl" /></Field>
            </div>
          </Section>

          {/* Notas */}
          <Section title="Descrição e observações">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Descrição interna"><Input value={form.description} onChange={(e) => set("description", e.target.value)} className="rounded-xl" placeholder="Ex: Campanha influenciadora Camilla" /></Field>
              <Field label="Observações"><Input value={form.notes} onChange={(e) => set("notes", e.target.value)} className="rounded-xl" /></Field>
            </div>
          </Section>

          <div className="flex items-center gap-2 rounded-xl p-3" style={{ background: "var(--fc-primary-lt)" }}>
            <Info size={14} style={{ color: "var(--fc-primary)" }} />
            <p className="text-[11px]" style={{ color: "var(--fc-primary)" }}>A recompensa só é gerada quando o contrato indicado estiver assinado e com pagamento confirmado.</p>
          </div>

          <Button onClick={save} disabled={saving} className="rounded-xl gap-2 w-full">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} {editingId ? "Salvar cupom" : "Criar cupom"}
          </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Listagem */}
      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="animate-spin" size={22} style={{ color: "var(--fc-text-400)" }} /></div>
      ) : coupons.length === 0 ? (
        <div className="rounded-[22px] border p-10 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
          <Ticket size={40} className="mx-auto mb-3" style={{ color: "var(--fc-text-300)" }} />
          <p className="font-semibold" style={{ color: "var(--fc-text-900)" }}>Nenhum cupom ainda</p>
          <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>Crie o primeiro cupom de indicação acima.</p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {coupons.map((c) => {
            const mm = metricsByCoupon[c.id] || { closed: 0, revenue: 0, discountGiven: 0, creditTotal: 0, creditUsed: 0, creditAvail: 0 };
            const st = statusOf(c);
            return (
              <div key={c.id} className="rounded-[22px] border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)", opacity: c.active && st !== "Expirado" ? 1 : 0.7 }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-black text-lg tracking-tight truncate" style={{ color: "var(--fc-text-900)" }}>{c.code}</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: st === "Ativo" ? "var(--fc-green-bg)" : st === "Expirado" ? "var(--fc-pink-bg)" : "var(--fc-bg)", color: st === "Ativo" ? "var(--fc-green-dk)" : st === "Expirado" ? "var(--fc-pink-dk)" : "var(--fc-text-500)" }}>{st}</span>
                    </div>
                    <p className="text-[12px] mt-0.5" style={{ color: "var(--fc-text-500)" }}>
                      {c.referrer_name || "—"} · {REFERRER_TYPES.find((t) => t.v === c.referrer_type)?.label}
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <IconBtn title="Copiar cupom" onClick={() => copyText(c.code, "Cupom copiado!")}><Copy size={15} /></IconBtn>
                    <IconBtn title="Copiar link do indicador" onClick={() => copyText(`${window.location.origin}/indicador/${c.public_token}`, "Link do indicador copiado!")}><Link2 size={15} /></IconBtn>
                    <IconBtn title="Ver detalhes" onClick={() => setDetailId(c.id)}><Eye size={15} /></IconBtn>
                    <IconBtn title="Editar" onClick={() => openEdit(c)}><Pencil size={15} /></IconBtn>
                    <IconBtn title={c.active ? "Inativar" : "Ativar"} color={c.active ? "var(--fc-green)" : "var(--fc-text-400)"} onClick={() => toggle(c)}><Power size={15} /></IconBtn>
                    <IconBtn title="Excluir" color="var(--fc-pink)" onClick={() => remove(c)}><Trash2 size={15} /></IconBtn>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-3">
                  <Stat label="Cliente" value={discountLabel(c)} />
                  <Stat label="Indicador" value={rewardLabel(c)} />
                  <Stat label="Contratos" value={String(mm.closed)} />
                  <Stat label="Receita" value={fmt(mm.revenue)} />
                  <Stat label="Crédito acum." value={fmt(mm.creditTotal)} />
                  <Stat label="Disponível" value={fmt(mm.creditAvail)} accent="var(--fc-green-dk)" />
                </div>

                <div className="flex gap-2 mt-3">
                  <Button size="sm" variant="outline" className="flex-1 rounded-xl gap-1.5 text-[12px]" onClick={() => copyText(msgReferrer(c), "Mensagem para o indicador copiada!")}><MessageCircle size={13} /> Msg indicador</Button>
                  <Button size="sm" variant="outline" className="flex-1 rounded-xl gap-1.5 text-[12px]" onClick={() => copyText(msgCustomer(c), "Mensagem para o cliente copiada!")}><MessageCircle size={13} /> Msg cliente</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detalhes */}
      <Dialog open={!!detailId} onOpenChange={(o) => { if (!o) setDetailId(null); }}>
        <DialogContent hideGrab className="max-w-lg">
          {detail && (() => {
            const mm = metricsByCoupon[detail.id] || { closed: 0, revenue: 0, discountGiven: 0, creditTotal: 0, creditUsed: 0, creditAvail: 0 };
            const linked = contracts.filter((x) => (x.coupon_code || "").toUpperCase() === detail.code.toUpperCase());
            return (
              <div className="space-y-4">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2"><Ticket size={18} style={{ color: "var(--fc-primary)" }} /> {detail.code}</DialogTitle>
                  <p className="text-[12px]" style={{ color: "var(--fc-text-500)" }}>{detail.referrer_name || "—"} · {REFERRER_TYPES.find((t) => t.v === detail.referrer_type)?.label} · {statusOf(detail)}</p>
                </DialogHeader>

                {(detail.referrer_instagram || detail.referrer_whatsapp) && (
                  <div className="flex flex-wrap gap-2 text-[12px]">
                    {detail.referrer_instagram && <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1" style={{ background: "var(--fc-bg)" }}><Instagram size={12} /> {detail.referrer_instagram}</span>}
                    {detail.referrer_whatsapp && <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1" style={{ background: "var(--fc-bg)" }}><MessageCircle size={12} /> {detail.referrer_whatsapp}</span>}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Desconto cliente" value={discountLabel(detail)} />
                  <Stat label="Recompensa" value={rewardLabel(detail)} />
                  <Stat label="Usos" value={String(linked.length)} />
                  <Stat label="Contratos fechados" value={String(mm.closed)} />
                  <Stat label="Receita gerada" value={fmt(mm.revenue)} />
                  <Stat label="Descontos dados" value={fmt(mm.discountGiven)} />
                  <Stat label="Crédito gerado" value={fmt(mm.creditTotal)} />
                  <Stat label="Crédito usado" value={fmt(mm.creditUsed)} />
                  <Stat label="Disponível" value={fmt(mm.creditAvail)} accent="var(--fc-green-dk)" />
                </div>

                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: "var(--fc-text-400)" }}>Contratos vinculados</p>
                  {linked.length === 0 ? (
                    <p className="text-[12px]" style={{ color: "var(--fc-text-400)" }}>Nenhum contrato usou este cupom ainda.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {linked.map((x) => (
                        <div key={x.id} className="flex items-center justify-between rounded-xl px-3 py-2 text-[12px]" style={{ background: "var(--fc-bg)" }}>
                          <span style={{ color: "var(--fc-text-700)" }}>{fmt(x.total_value)} · desconto {fmt(x.discount_value || 0)}</span>
                          <span className="font-semibold" style={{ color: "var(--fc-text-500)" }}>{x.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Link do indicador */}
                <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--fc-primary-lt)" }}>
                  <p className="text-[11px] font-semibold" style={{ color: "var(--fc-primary)" }}>Link do indicador (acompanhamento do resultado)</p>
                  <div className="flex gap-2">
                    <input readOnly value={`${window.location.origin}/indicador/${detail.public_token}`} className="flex-1 min-w-0 text-[11px] rounded-lg px-2.5 h-9 bg-white border" style={{ borderColor: "var(--fc-border)", color: "var(--fc-text-600, var(--fc-text-700))" }} />
                    <Button size="sm" className="rounded-lg h-9 shrink-0 gap-1.5" onClick={() => copyText(`${window.location.origin}/indicador/${detail.public_token}`, "Link do indicador copiado!")}><Link2 size={14} /> Copiar</Button>
                  </div>
                </div>

                <div className="rounded-xl p-3" style={{ background: "var(--fc-bg)" }}>
                  <p className="text-[11px]" style={{ color: "var(--fc-text-500)" }}>O crédito pode ser usado em uma futura locação, respeitando o limite de <b>{detail.max_credit_usage_percent}%</b> do valor e validade de <b>{detail.credit_validity_days} dias</b>.</p>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ============================ Subcomponentes ============================ */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-widest mb-2.5" style={{ color: "var(--fc-text-400)" }}>{title}</p>
      {children}
    </div>
  );
}
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      {children}
      {hint && <p className="text-[10px] mt-1" style={{ color: "var(--fc-text-400)" }}>{hint}</p>}
    </div>
  );
}
function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex-1 h-10 rounded-xl text-sm font-semibold transition-all"
      style={{ background: on ? "var(--fc-primary)" : "var(--fc-bg)", color: on ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{children}</button>
  );
}
function IconBtn({ title, onClick, color, children }: { title: string; onClick: () => void; color?: string; children: React.ReactNode }) {
  return (
    <button title={title} onClick={onClick} className="h-8 w-8 grid place-items-center rounded-lg" style={{ background: "var(--fc-bg)", color: color || "var(--fc-text-500)" }}>{children}</button>
  );
}
function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-xl px-2.5 py-2" style={{ background: "var(--fc-bg)" }}>
      <p className="text-[9px] uppercase font-bold tracking-wider" style={{ color: "var(--fc-text-400)" }}>{label}</p>
      <p className="text-[13px] font-black tabular-nums truncate" style={{ color: accent || "var(--fc-text-900)" }}>{value}</p>
    </div>
  );
}
