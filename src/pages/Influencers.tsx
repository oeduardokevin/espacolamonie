import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Sparkles, Plus, Loader2, Search, MessageCircle, Pencil, Trash2, Instagram,
  Users as UsersIcon, ExternalLink, Wand2, Check, X, TrendingUp, Wallet, Eye,
  SlidersHorizontal, Clock, Radar,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TabBar } from "@/components/ui/TabBar";
import { waLink } from "@/lib/contact";
import { getAuthUser } from "@/lib/authUser";

type Influencer = {
  id: string; name: string; handle: string | null; platform: string; region: string | null;
  size_category: "pequeno" | "medio" | "grande"; niche: string | null; followers: number | null;
  contact_whatsapp: string | null; contact_email: string | null; profile_url: string | null;
  status: string; coupon_id: string | null; notes: string | null; source: string;
};
type Coupon = { id: string; code: string };
type ContractLite = { coupon_code: string | null; total_value: number; status: string; payment_status: string };
type AIResult = { name: string; handle: string; platform: string; followers_estimate: number; size_category: string; region: string; niche: string; why: string; profile_url: string };
type Interaction = { id: string; type: string; note: string | null; created_at: string };

const SIZES = [{ v: "pequeno", label: "Pequeno" }, { v: "medio", label: "Médio" }, { v: "grande", label: "Grande" }];
const SIZE_LABEL: Record<string, string> = { pequeno: "Pequeno", medio: "Médio", grande: "Grande" };
const STATUS = [
  { v: "prospecto", label: "Prospecto", color: "#64748b" },
  { v: "contatado", label: "Contatado", color: "#2563eb" },
  { v: "negociando", label: "Negociando", color: "#d97706" },
  { v: "parceria_ativa", label: "Parceria ativa", color: "#16a34a" },
  { v: "encerrada", label: "Encerrada", color: "#dc2626" },
];
const statusInfo = (v: string) => STATUS.find((s) => s.v === v) || STATUS[0];
const fmt = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtNum = (n: number | null) => (n && n > 0 ? n.toLocaleString("pt-BR") : "—");
const INTEREST_SUGG = ["Casamentos", "Festas", "Noivas", "Decoração", "Eventos", "Buffet", "Aniversários", "Debutantes", "Chá de bebê"];
const HASHTAG_SUGG = ["#casamento", "#casamentobh", "#espacodefestas", "#festas", "#noivas", "#decoracao", "#eventos"];
const REGION_SUGG = [
  "Justinópolis, Ribeirão das Neves - MG",
  "Ribeirão das Neves - MG",
  "Belo Horizonte - MG",
  "Região Metropolitana de BH - MG",
  "Contagem - MG",
  "Betim - MG",
  "Vespasiano - MG",
  "Santa Luzia - MG",
];

const emptyForm = {
  name: "", handle: "", platform: "instagram", region: "", size_category: "pequeno",
  niche: "", followers: "", contact_whatsapp: "", contact_email: "", profile_url: "",
  status: "prospecto", coupon_id: "", notes: "",
};

export default function Influencers() {
  const [tab, setTab] = useState("parcerias");
  const [loading, setLoading] = useState(true);
  const [list, setList] = useState<Influencer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [contracts, setContracts] = useState<ContractLite[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: any) => setForm((f) => ({ ...f, [k]: v }));

  // Descobrir (IA)
  const [searchOpen, setSearchOpen] = useState(false);
  const [sf, setSf] = useState({ region: "", platform: "instagram", fmin: "", fmax: "", interests: [] as string[], hashtags: [] as string[] });
  const [interestInput, setInterestInput] = useState("");
  const [hashtagInput, setHashtagInput] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<AIResult[]>([]);
  const [added, setAdded] = useState<Record<string, boolean>>({});

  // Detalhes / histórico
  const [detail, setDetail] = useState<Influencer | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [intType, setIntType] = useState("whatsapp");
  const [intNote, setIntNote] = useState("");

  const load = async () => {
    setLoading(true);
    const [inf, cp, ct] = await Promise.all([
      (supabase.from("influencers" as any) as any).select("*").order("created_at", { ascending: false }),
      (supabase.from("coupons" as any) as any).select("id, code"),
      (supabase.from("contracts" as any) as any).select("coupon_code, total_value, status, payment_status").not("coupon_code", "is", null),
    ]);
    setList((inf.data as Influencer[]) || []);
    setCoupons((cp.data as Coupon[]) || []);
    setContracts((ct.data as ContractLite[]) || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const codeById = useMemo(() => Object.fromEntries(coupons.map((c) => [c.id, c.code])), [coupons]);

  const metricsFor = (i: Influencer) => {
    if (!i.coupon_id) return { closed: 0, revenue: 0 };
    const code = (codeById[i.coupon_id] || "").toUpperCase();
    const cts = contracts.filter((x) => (x.coupon_code || "").toUpperCase() === code);
    const closed = cts.filter((x) => ["signed", "confirmed"].includes(x.status) || ["deposit_paid", "paid_full"].includes(x.payment_status));
    return { closed: closed.length, revenue: closed.reduce((s, x) => s + Number(x.total_value), 0) };
  };

  const dash = useMemo(() => {
    const ativas = list.filter((i) => i.status === "parceria_ativa").length;
    const alcance = list.reduce((s, i) => s + (i.followers || 0), 0);
    const linkedCodes = new Set(list.filter((i) => i.coupon_id).map((i) => (codeById[i.coupon_id!] || "").toUpperCase()).filter(Boolean));
    const cts = contracts.filter((x) => linkedCodes.has((x.coupon_code || "").toUpperCase()));
    const closed = cts.filter((x) => ["signed", "confirmed"].includes(x.status) || ["deposit_paid", "paid_full"].includes(x.payment_status));
    return { ativas, alcance, contratos: closed.length, receita: closed.reduce((s, x) => s + Number(x.total_value), 0), total: list.length };
  }, [list, contracts, codeById]);

  const filtered = useMemo(() => (statusFilter === "all" ? list : list.filter((i) => i.status === statusFilter)), [list, statusFilter]);
  const counts = useMemo(() => { const c: Record<string, number> = { all: list.length }; for (const s of STATUS) c[s.v] = list.filter((i) => i.status === s.v).length; return c; }, [list]);

  /* ------- CRUD ------- */
  const openNew = () => { setForm({ ...emptyForm }); setEditingId(null); setShowForm(true); };
  const openEdit = (i: Influencer) => {
    setEditingId(i.id);
    setForm({ name: i.name, handle: i.handle || "", platform: i.platform, region: i.region || "", size_category: i.size_category, niche: i.niche || "", followers: i.followers ? String(i.followers) : "", contact_whatsapp: i.contact_whatsapp || "", contact_email: i.contact_email || "", profile_url: i.profile_url || "", status: i.status, coupon_id: i.coupon_id || "", notes: i.notes || "" });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.name.trim()) { toast.error("Informe o nome"); return; }
    setSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      const h = form.handle.trim().replace(/^@/, "");
      const payload: any = { name: form.name.trim(), handle: h ? "@" + h : null, platform: form.platform, region: form.region.trim() || null, size_category: form.size_category, niche: form.niche.trim() || null, followers: form.followers ? parseInt(form.followers.replace(/\D/g, "")) : null, contact_whatsapp: form.contact_whatsapp.trim() || null, contact_email: form.contact_email.trim() || null, profile_url: form.profile_url.trim() || null, status: form.status, coupon_id: form.coupon_id || null, notes: form.notes.trim() || null };
      if (editingId) { await (supabase.from("influencers" as any) as any).update(payload).eq("id", editingId); toast.success("Atualizado!"); }
      else { await (supabase.from("influencers" as any) as any).insert({ ...payload, user_id: user?.id, source: "manual" }); toast.success("Adicionado!"); }
      setShowForm(false); setEditingId(null); setForm({ ...emptyForm }); await load();
    } catch { toast.error("Erro ao salvar"); } finally { setSaving(false); }
  };
  const remove = async (i: Influencer) => { if (!confirm(`Excluir ${i.name}?`)) return; await (supabase.from("influencers" as any) as any).delete().eq("id", i.id); setList((p) => p.filter((x) => x.id !== i.id)); toast.success("Excluído"); };
  const setStatus = async (i: Influencer, status: string) => { await (supabase.from("influencers" as any) as any).update({ status }).eq("id", i.id); setList((p) => p.map((x) => (x.id === i.id ? { ...x, status } : x))); };

  /* ------- Detalhes / histórico ------- */
  const openDetail = async (i: Influencer) => {
    setDetail(i); setInteractions([]); setIntNote("");
    const { data } = await (supabase.from("influencer_interactions" as any) as any).select("id, type, note, created_at").eq("influencer_id", i.id).order("created_at", { ascending: false });
    setInteractions((data as Interaction[]) || []);
  };
  const addInteraction = async () => {
    if (!detail) return;
    const { data: { user } } = await getAuthUser();
    const { data } = await (supabase.from("influencer_interactions" as any) as any).insert({ user_id: user?.id, influencer_id: detail.id, type: intType, note: intNote.trim() || null }).select("id, type, note, created_at").single();
    if (data) setInteractions((p) => [data as Interaction, ...p]);
    setIntNote(""); toast.success("Contato registrado");
  };

  /* ------- Busca IA ------- */
  const preset = (fmin: string, fmax: string) => setSf((s) => ({ ...s, fmin, fmax }));
  const toggleInterest = (v: string) => setSf((s) => ({ ...s, interests: s.interests.includes(v) ? s.interests.filter((x) => x !== v) : [...s.interests, v] }));
  const addHashtag = (v: string) => { const t = v.trim().replace(/^#?/, "#"); if (t.length > 1 && !sf.hashtags.includes(t)) setSf((s) => ({ ...s, hashtags: [...s.hashtags, t] })); setHashtagInput(""); };
  const runSearch = async () => {
    setSearchOpen(false); setSearching(true); setResults([]); setAdded({}); setTab("descobrir");
    try {
      const body = { region: sf.region, platform: sf.platform, followers_min: sf.fmin ? parseInt(sf.fmin.replace(/\D/g, "")) : 0, followers_max: sf.fmax ? parseInt(sf.fmax.replace(/\D/g, "")) : 0, niche: sf.interests.join(", "), hashtag: sf.hashtags.join(" ") };
      const { data, error } = await supabase.functions.invoke("crm-influencer-search", { body });
      if (error) throw error;
      const res = (data?.results as AIResult[]) || [];
      setResults(res);
      if (res.length === 0) toast.info("Nenhum resultado. Ajuste os filtros.");
    } catch (e: any) { toast.error(e?.message || "Erro na busca por IA."); } finally { setSearching(false); }
  };
  const addFromAI = async (r: AIResult, idx: number) => {
    try {
      const { data: { user } } = await getAuthUser();
      const size = ["pequeno", "medio", "grande"].includes(r.size_category) ? r.size_category : "pequeno";
      await (supabase.from("influencers" as any) as any).insert({ user_id: user?.id, name: r.name, handle: r.handle ? (r.handle.startsWith("@") ? r.handle : "@" + r.handle) : null, platform: r.platform || "instagram", region: r.region || sf.region || null, size_category: size, niche: r.niche || null, followers: r.followers_estimate || null, profile_url: r.profile_url || null, status: "prospecto", source: "ia", notes: r.why || null });
      setAdded((a) => ({ ...a, [idx]: true })); toast.success(`${r.name} adicionado`); load();
    } catch { toast.error("Erro ao adicionar"); }
  };

  const activeFilterChips = [
    sf.region && sf.region, sf.platform, sf.fmin || sf.fmax ? `${sf.fmin || "0"}–${sf.fmax || "∞"} seg.` : "",
    ...sf.interests, ...sf.hashtags,
  ].filter(Boolean);

  return (
    <div className="animate-fade-in space-y-6">
      <datalist id="lam-regions">{REGION_SUGG.map((r) => <option key={r} value={r} />)}</datalist>
      {/* Hero */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-[26px] p-6 sm:p-7"
        style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 55%, #35896a 100%)", boxShadow: "0 14px 38px rgba(20,60,44,0.28)" }}>
        <div className="absolute -right-8 -top-10 w-40 h-40 rounded-full" style={{ background: "rgba(255,255,255,0.10)" }} />
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] mb-1.5" style={{ color: "rgba(255,255,255,0.72)" }}>Divulgação</p>
            <h1 className="text-[26px] sm:text-[30px] font-black tracking-tight leading-none" style={{ color: "#fff", letterSpacing: "-0.03em" }}>Influenciadores</h1>
            <p className="text-[13px] mt-2 font-medium" style={{ color: "rgba(255,255,255,0.85)" }}>Encontre, contate e gerencie parcerias para divulgar o Espaço Lamoniê.</p>
          </div>
          <div className="shrink-0 w-14 h-14 rounded-2xl grid place-items-center" style={{ background: "rgba(255,255,255,0.16)" }}><Sparkles size={26} color="#fff" /></div>
        </div>
      </motion.div>

      {/* Dashboard */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Parcerias ativas", value: String(dash.ativas), sub: `${dash.total} no total`, icon: UsersIcon, bg: "var(--fc-green-bg)", color: "var(--fc-green-dk)" },
          { label: "Alcance somado", value: fmtNum(dash.alcance), sub: "seguidores", icon: TrendingUp, bg: "#eff6ff", color: "#2563eb" },
          { label: "Contratos via influ.", value: String(dash.contratos), icon: Sparkles, bg: "var(--fc-primary-lt)", color: "var(--fc-primary)" },
          { label: "Receita via influ.", value: fmt(dash.receita), icon: Wallet, bg: "#fffaeb", color: "#d97706" },
        ].map((s) => (
          <div key={s.label} className="rounded-[22px] border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: "var(--fc-text-400)" }}>{s.label}</span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: s.bg, color: s.color }}><s.icon size={16} /></span>
            </div>
            <p className="text-lg font-black tabular-nums truncate" style={{ color: "var(--fc-text-900)" }}>{s.value}</p>
            {s.sub && <p className="text-[10px] mt-0.5" style={{ color: "var(--fc-text-400)" }}>{s.sub}</p>}
          </div>
        ))}
      </div>

      <TabBar tabs={[{ id: "parcerias", label: "Parcerias", Icon: UsersIcon }, { id: "descobrir", label: "Descobrir", Icon: Wand2 }]} active={tab} onChange={setTab} />

      {tab === "parcerias" ? (
        <>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex gap-1.5 flex-wrap">
              {[{ v: "all", label: "Todos" }, ...STATUS].map((s) => (
                <button key={s.v} onClick={() => setStatusFilter(s.v)} className="text-[12px] font-semibold px-3 h-8 rounded-full transition-all"
                  style={{ background: statusFilter === s.v ? "var(--fc-primary)" : "var(--fc-surface)", color: statusFilter === s.v ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>
                  {s.label}{typeof (counts as any)[s.v] === "number" ? ` ${(counts as any)[s.v]}` : ""}
                </button>
              ))}
            </div>
            <Button onClick={openNew} className="gap-2 rounded-xl"><Plus size={16} /> Novo influenciador</Button>
          </div>

          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="animate-spin" size={22} style={{ color: "var(--fc-text-400)" }} /></div>
          ) : filtered.length === 0 ? (
            <div className="rounded-[22px] border p-10 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
              <Sparkles size={40} className="mx-auto mb-3" style={{ color: "var(--fc-text-300)" }} />
              <p className="font-semibold" style={{ color: "var(--fc-text-900)" }}>Nenhum influenciador aqui</p>
              <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>Adicione manualmente ou use a aba <b>Descobrir</b>.</p>
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {filtered.map((i) => {
                const si = statusInfo(i.status); const cp = i.coupon_id ? codeById[i.coupon_id] : null; const mm = metricsFor(i);
                return (
                  <div key={i.id} className="rounded-[22px] border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-[15px] truncate" style={{ color: "var(--fc-text-900)" }}>{i.name}</p>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}>{SIZE_LABEL[i.size_category]}</span>
                        </div>
                        <p className="text-[12px] mt-0.5 flex items-center gap-1.5 truncate" style={{ color: "var(--fc-text-500)" }}>
                          {i.handle && <span className="inline-flex items-center gap-1"><Instagram size={12} /> {i.handle}</span>}
                          {i.region && <span>· {i.region}</span>}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-1 rounded-full shrink-0" style={{ background: `${si.color}1a`, color: si.color }}>{si.label}</span>
                    </div>

                    <div className="flex items-center gap-3 mt-2 text-[12px] flex-wrap" style={{ color: "var(--fc-text-500)" }}>
                      <span><b style={{ color: "var(--fc-text-900)" }}>{fmtNum(i.followers)}</b> seg.</span>
                      {i.niche && <span className="truncate">· {i.niche}</span>}
                      {cp && <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ background: "var(--fc-bg)" }}>Cupom {cp} · {mm.closed} contr. · {fmt(mm.revenue)}</span>}
                    </div>

                    <div className="flex gap-1 mt-3 flex-wrap">
                      {STATUS.map((s) => (
                        <button key={s.v} onClick={() => setStatus(i, s.v)} className="text-[10px] font-semibold px-2 py-1 rounded-full transition-all"
                          style={{ background: i.status === s.v ? s.color : "var(--fc-bg)", color: i.status === s.v ? "#fff" : "var(--fc-text-500)" }}>{s.label}</button>
                      ))}
                    </div>

                    <div className="flex gap-2 mt-3">
                      {i.contact_whatsapp && (
                        <Button size="sm" className="flex-1 rounded-xl gap-1.5 text-[12px]" style={{ background: "#25D366", color: "#fff" }}
                          onClick={() => window.open(waLink(i.contact_whatsapp!, `Olá ${i.name}! Somos do Espaço Lamoniê (espaço para casamentos e festas). Gostaríamos de conversar sobre uma parceria de divulgação. Podemos falar?`), "_blank", "noopener,noreferrer")}><MessageCircle size={13} /> WhatsApp</Button>
                      )}
                      <Button size="sm" variant="outline" className="rounded-xl gap-1.5 text-[12px]" onClick={() => openDetail(i)}><Eye size={13} /> Detalhes</Button>
                      <Button size="sm" variant="outline" className="rounded-xl" onClick={() => openEdit(i)}><Pencil size={14} /></Button>
                      <Button size="sm" variant="outline" className="rounded-xl text-destructive" onClick={() => remove(i)}><Trash2 size={14} /></Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Descobrir */
        <>
          <div className="rounded-[22px] border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}><Radar size={16} /></span>
                <div>
                  <p className="text-[14px] font-bold" style={{ color: "var(--fc-text-900)" }}>Busca de influenciadores por IA</p>
                  <p className="text-[11px]" style={{ color: "var(--fc-text-500)" }}>Defina o público-alvo e a IA busca candidatos reais na web.</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setSearchOpen(true)} className="rounded-xl gap-2"><SlidersHorizontal size={16} /> Configurar público</Button>
                <Button onClick={runSearch} disabled={searching} className="rounded-xl gap-2">{searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />} Buscar</Button>
              </div>
            </div>
            {activeFilterChips.length > 0 && (
              <div className="flex gap-1.5 flex-wrap mt-3">
                {activeFilterChips.map((c, i) => (<span key={i} className="text-[11px] font-semibold px-2.5 py-1 rounded-full" style={{ background: "var(--fc-bg)", color: "var(--fc-text-600, var(--fc-text-700))" }}>{c}</span>))}
              </div>
            )}
          </div>

          {searching ? (
            <div className="flex flex-col items-center py-12 gap-2" style={{ color: "var(--fc-text-400)" }}><Loader2 className="animate-spin" size={24} /><p className="text-sm">Buscando na web…</p></div>
          ) : results.length > 0 ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {results.map((r, idx) => (
                <div key={idx} className="rounded-[22px] border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-[15px] truncate" style={{ color: "var(--fc-text-900)" }}>{r.name}</p>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}>{SIZE_LABEL[r.size_category] || r.size_category}</span>
                  </div>
                  <p className="text-[12px] mt-0.5 truncate" style={{ color: "var(--fc-text-500)" }}>{r.handle} {r.region ? `· ${r.region}` : ""} {r.followers_estimate ? `· ~${fmtNum(r.followers_estimate)} seg.` : ""}</p>
                  {r.why && <p className="text-[12px] mt-2" style={{ color: "var(--fc-text-600, var(--fc-text-700))" }}>{r.why}</p>}
                  <div className="flex gap-2 mt-3">
                    <Button size="sm" disabled={added[idx]} className="flex-1 rounded-xl gap-1.5 text-[12px]" onClick={() => addFromAI(r, idx)}>{added[idx] ? <><Check size={13} /> Adicionado</> : <><Plus size={13} /> Adicionar</>}</Button>
                    {r.profile_url && <Button size="sm" variant="outline" className="rounded-xl gap-1.5 text-[12px]" onClick={() => window.open(r.profile_url, "_blank", "noopener,noreferrer")}><ExternalLink size={13} /> Ver</Button>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-[22px] border p-10 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
              <Radar size={40} className="mx-auto mb-3" style={{ color: "var(--fc-text-300)" }} />
              <p className="font-semibold" style={{ color: "var(--fc-text-900)" }}>Configure o público e busque</p>
              <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>Toque em "Configurar público" para definir região, tamanho, interesses e hashtags.</p>
            </div>
          )}
        </>
      )}

      {/* ── Modal de busca (estilo FB Ads) ── */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="text-[16px] font-bold flex items-center gap-2"><SlidersHorizontal size={18} style={{ color: "var(--fc-primary)" }} /> Público-alvo</DialogTitle></DialogHeader>
          <div className="space-y-5">
            <FSection title="Localização">
              <Input list="lam-regions" value={sf.region} onChange={(e) => setSf({ ...sf, region: e.target.value })} placeholder="Ex: Justinópolis, Ribeirão das Neves - MG" className="rounded-xl" />
              <p className="text-[10px] mt-1" style={{ color: "var(--fc-text-400)" }}>Digite para ver sugestões da sua região.</p>
            </FSection>
            <FSection title="Plataforma">
              <div className="flex gap-2">
                {["instagram", "tiktok"].map((p) => (<button key={p} type="button" onClick={() => setSf({ ...sf, platform: p })} className="flex-1 h-10 rounded-xl text-sm font-semibold capitalize" style={{ background: sf.platform === p ? "var(--fc-primary)" : "var(--fc-bg)", color: sf.platform === p ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{p}</button>))}
              </div>
            </FSection>
            <FSection title="Tamanho do público (seguidores)">
              <div className="flex gap-1.5 flex-wrap mb-2">
                <Chip on={!sf.fmin && !sf.fmax} onClick={() => preset("", "")}>Qualquer</Chip>
                <Chip on={sf.fmin === "" && sf.fmax === "50000"} onClick={() => preset("", "50000")}>Pequeno</Chip>
                <Chip on={sf.fmin === "50000" && sf.fmax === "500000"} onClick={() => preset("50000", "500000")}>Médio</Chip>
                <Chip on={sf.fmin === "500000" && sf.fmax === ""} onClick={() => preset("500000", "")}>Grande</Chip>
              </div>
              <div className="flex items-center gap-2">
                <Input value={sf.fmin} onChange={(e) => setSf({ ...sf, fmin: e.target.value })} inputMode="numeric" placeholder="mín" className="rounded-xl" />
                <span className="text-[12px]" style={{ color: "var(--fc-text-400)" }}>até</span>
                <Input value={sf.fmax} onChange={(e) => setSf({ ...sf, fmax: e.target.value })} inputMode="numeric" placeholder="máx" className="rounded-xl" />
              </div>
            </FSection>
            <FSection title="Interesses / nicho">
              <div className="flex gap-1.5 flex-wrap mb-2">
                {[...INTEREST_SUGG.filter((v) => !sf.interests.includes(v)), ...sf.interests].map((v) => (
                  <button key={v} type="button" onClick={() => toggleInterest(v)} className="text-[12px] font-semibold px-3 h-8 rounded-full inline-flex items-center gap-1"
                    style={{ background: sf.interests.includes(v) ? "var(--fc-primary)" : "var(--fc-bg)", color: sf.interests.includes(v) ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{v}{sf.interests.includes(v) && <X size={11} />}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input value={interestInput} onChange={(e) => setInterestInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (interestInput.trim()) { toggleInterest(interestInput.trim()); setInterestInput(""); } } }} placeholder="Adicionar outro interesse" className="rounded-xl" />
                <Button type="button" variant="outline" className="rounded-xl shrink-0" onClick={() => { if (interestInput.trim()) { toggleInterest(interestInput.trim()); setInterestInput(""); } }}><Plus size={16} /></Button>
              </div>
            </FSection>
            <FSection title="Hashtags a procurar">
              <div className="flex gap-1.5 flex-wrap mb-2">
                {[...HASHTAG_SUGG.filter((h) => !sf.hashtags.includes(h)), ...sf.hashtags].map((v) => (
                  <button key={v} type="button" onClick={() => sf.hashtags.includes(v) ? setSf((s) => ({ ...s, hashtags: s.hashtags.filter((x) => x !== v) })) : addHashtag(v)} className="text-[12px] font-semibold px-3 h-8 rounded-full inline-flex items-center gap-1"
                    style={{ background: sf.hashtags.includes(v) ? "var(--fc-primary)" : "var(--fc-bg)", color: sf.hashtags.includes(v) ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{v}{sf.hashtags.includes(v) && <X size={11} />}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input value={hashtagInput} onChange={(e) => setHashtagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addHashtag(hashtagInput); } }} placeholder="#suahashtag" className="rounded-xl" />
                <Button type="button" variant="outline" className="rounded-xl shrink-0" onClick={() => addHashtag(hashtagInput)}><Plus size={16} /></Button>
              </div>
            </FSection>
          </div>
          <Button onClick={runSearch} disabled={searching} className="rounded-xl gap-2 w-full"><Search size={16} /> Buscar influenciadores</Button>
        </DialogContent>
      </Dialog>

      {/* ── Modal cadastro/edição ── */}
      <Dialog open={showForm} onOpenChange={(o) => { if (!o) { setShowForm(false); setEditingId(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle className="text-[16px] font-bold">{editingId ? "Editar influenciador" : "Novo influenciador"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label className="text-xs">Nome</Label><Input value={form.name} onChange={(e) => set("name", e.target.value)} className="rounded-xl" /></div>
            <div><Label className="text-xs">@ / usuário</Label><Input value={form.handle} onChange={(e) => set("handle", e.target.value)} placeholder="@usuario" className="rounded-xl" /></div>
            <div><Label className="text-xs">Plataforma</Label><Input value={form.platform} onChange={(e) => set("platform", e.target.value)} className="rounded-xl" /></div>
            <div><Label className="text-xs">Região</Label><Input list="lam-regions" value={form.region} onChange={(e) => set("region", e.target.value)} className="rounded-xl" /></div>
            <div><Label className="text-xs">Seguidores</Label><Input value={form.followers} onChange={(e) => set("followers", e.target.value)} inputMode="numeric" className="rounded-xl" /></div>
            <div>
              <Label className="text-xs">Tamanho</Label>
              <div className="flex gap-1.5 mt-1">{SIZES.map((s) => (<button key={s.v} type="button" onClick={() => set("size_category", s.v)} className="flex-1 text-[12px] font-semibold h-9 rounded-xl" style={{ background: form.size_category === s.v ? "var(--fc-primary)" : "var(--fc-bg)", color: form.size_category === s.v ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{s.label}</button>))}</div>
            </div>
            <div><Label className="text-xs">Nicho</Label><Input value={form.niche} onChange={(e) => set("niche", e.target.value)} className="rounded-xl" /></div>
            <div><Label className="text-xs">WhatsApp</Label><Input value={form.contact_whatsapp} onChange={(e) => set("contact_whatsapp", e.target.value)} className="rounded-xl" /></div>
            <div><Label className="text-xs">E-mail</Label><Input value={form.contact_email} onChange={(e) => set("contact_email", e.target.value)} className="rounded-xl" /></div>
            <div className="sm:col-span-2"><Label className="text-xs">Link do perfil</Label><Input value={form.profile_url} onChange={(e) => set("profile_url", e.target.value)} placeholder="https://instagram.com/..." className="rounded-xl" /></div>
            <div>
              <Label className="text-xs">Status</Label>
              <select value={form.status} onChange={(e) => set("status", e.target.value)} className="w-full h-10 rounded-xl border px-2 text-sm" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>{STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}</select>
            </div>
            <div>
              <Label className="text-xs">Cupom vinculado</Label>
              <select value={form.coupon_id} onChange={(e) => set("coupon_id", e.target.value)} className="w-full h-10 rounded-xl border px-2 text-sm" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}><option value="">— nenhum —</option>{coupons.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select>
            </div>
            <div className="sm:col-span-2"><Label className="text-xs">Observações</Label><Input value={form.notes} onChange={(e) => set("notes", e.target.value)} className="rounded-xl" /></div>
          </div>
          <Button onClick={save} disabled={saving} className="rounded-xl gap-2 w-full">{saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} {editingId ? "Salvar" : "Adicionar"}</Button>
        </DialogContent>
      </Dialog>

      {/* ── Modal detalhes / histórico ── */}
      <Dialog open={!!detail} onOpenChange={(o) => { if (!o) setDetail(null); }}>
        <DialogContent className="max-w-lg">
          {detail && (() => { const mm = metricsFor(detail); const cp = detail.coupon_id ? codeById[detail.coupon_id] : null; return (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="text-[16px] font-bold">{detail.name}</DialogTitle>
                <p className="text-[12px]" style={{ color: "var(--fc-text-500)" }}>{detail.handle || ""} {detail.region ? `· ${detail.region}` : ""} · {SIZE_LABEL[detail.size_category]} · {statusInfo(detail.status).label}</p>
              </DialogHeader>
              <div className="grid grid-cols-3 gap-2">
                <MiniStat label="Seguidores" value={fmtNum(detail.followers)} />
                <MiniStat label="Contratos" value={String(mm.closed)} />
                <MiniStat label="Receita" value={fmt(mm.revenue)} />
              </div>
              {cp && <p className="text-[12px]" style={{ color: "var(--fc-text-500)" }}>Cupom vinculado: <b>{cp}</b></p>}

              {/* Registrar contato */}
              <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--fc-bg)" }}>
                <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: "var(--fc-text-400)" }}>Registrar contato</p>
                <div className="flex gap-2">
                  <select value={intType} onChange={(e) => setIntType(e.target.value)} className="h-9 rounded-lg border px-2 text-[13px] shrink-0" style={{ borderColor: "var(--fc-border)", background: "var(--fc-surface)" }}>
                    <option value="whatsapp">WhatsApp</option><option value="dm">DM</option><option value="email">E-mail</option><option value="ligacao">Ligação</option><option value="nota">Nota</option>
                  </select>
                  <Input value={intNote} onChange={(e) => setIntNote(e.target.value)} placeholder="O que combinaram?" className="rounded-lg h-9" />
                  <Button size="sm" className="rounded-lg h-9 shrink-0" onClick={addInteraction}>Salvar</Button>
                </div>
              </div>

              {/* Histórico */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: "var(--fc-text-400)" }}>Histórico de contatos</p>
                {interactions.length === 0 ? (
                  <p className="text-[12px]" style={{ color: "var(--fc-text-400)" }}>Nenhum contato registrado ainda.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {interactions.map((it) => (
                      <div key={it.id} className="flex items-start gap-2 rounded-xl px-3 py-2" style={{ background: "var(--fc-bg)" }}>
                        <Clock size={13} className="mt-0.5 shrink-0" style={{ color: "var(--fc-text-400)" }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px]" style={{ color: "var(--fc-text-700)" }}><b className="capitalize">{it.type}</b>{it.note ? ` · ${it.note}` : ""}</p>
                          <p className="text-[10px]" style={{ color: "var(--fc-text-400)" }}>{new Date(it.created_at).toLocaleString("pt-BR")}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ); })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ============================ Subcomponentes ============================ */
function FSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (<div><p className="text-[11px] font-bold uppercase tracking-widest mb-2" style={{ color: "var(--fc-text-400)" }}>{title}</p>{children}</div>);
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (<button type="button" onClick={onClick} className="text-[12px] font-semibold px-3 h-8 rounded-full transition-all" style={{ background: on ? "var(--fc-primary)" : "var(--fc-bg)", color: on ? "#fff" : "var(--fc-text-500)", border: "1px solid var(--fc-border)" }}>{children}</button>);
}
function MiniStat({ label, value }: { label: string; value: string }) {
  return (<div className="rounded-xl px-2.5 py-2 text-center" style={{ background: "var(--fc-bg)" }}><p className="text-[9px] uppercase font-bold tracking-wider" style={{ color: "var(--fc-text-400)" }}>{label}</p><p className="text-[13px] font-black tabular-nums truncate" style={{ color: "var(--fc-text-900)" }}>{value}</p></div>);
}
