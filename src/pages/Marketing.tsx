import { useEffect, useState, useMemo, useCallback } from "react";
import {
  BarChart3, Users, FileText, DollarSign, TrendingUp, ArrowDown,
  Instagram, Megaphone, Heart, MessageCircle, Share2, Bookmark,
  Eye, UserPlus, ExternalLink, Settings2, RefreshCw, AlertCircle,
  Play, Image as ImageIcon, LayoutGrid, MousePointerClick as MousePointerIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIsMobile } from "@/hooks/use-mobile";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { motion, AnimatePresence } from "framer-motion";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Link } from "react-router-dom";
import { getCachedWindsorKey, loadWindsorKey, clearWindsorKey } from "@/lib/windsorKey";

// ─── Types ────────────────────────────────────────────────────────────────────
interface VisitRow { id: string; client_name: string; client_phone: string; lead_source: string; visit_date: string; status: string; client_id: string | null; created_at: string; }
interface ContractRow { id: string; client_id: string; source: string; status: string; total_value: number; deposit_value: number; payment_status: string; event_date: string; created_at: string; }
interface ClientRow { id: string; name: string; utm_source: string; }

interface IgProfile { followers_count: number; media_count: number; name: string; username: string; biography: string; }
interface IgDaily { date: string; views: number; likes: number; comments: number; shares: number; saves: number; total_interactions: number; reach_1d: number; follower_count_1d: number; }
interface IgPost { media_id: string; media_url: string; media_thumbnail_url: string | null; media_permalink: string; media_caption: string; media_type: string; media_like_count: number; media_comments_count: number; media_engagement: number; timestamp: string; }
interface MetaCampaignRow { date: string; account_id?: string; account_name?: string; campaign?: string; campaign_id?: string; spend?: number | string; impressions?: number | string; reach?: number | string; clicks?: number | string; inline_link_clicks?: number | string; cpc?: number | string; cpm?: number | string; ctr?: number | string; actions_lead?: number | string; unique_actions_lead?: number | string; }
interface CampaignClientRow { id: string; utm_source: string; utm_campaign: string; meta_campaign_id: string; created_at: string; }
interface CampaignVisitRow { id: string; client_id: string | null; lead_source: string; utm_campaign: string; meta_campaign_id: string; visit_date: string; status: string; }
interface CampaignContractRow { id: string; client_id: string; source: string; utm_source: string; utm_campaign: string; meta_campaign_id: string; status: string; total_value: number; created_at: string; }
interface CampaignPaymentRow { contract_id: string; amount: number; date: string; }

// ─── Helpers ──────────────────────────────────────────────────────────────────
function normalizeOrigin(src: string): "Orgânico" | "Tráfego Pago" {
  if (!src || src === "visita") return "Orgânico";
  const l = src.toLowerCase().trim();
  if (["tráfego pago", "trafego pago", "facebook", "instagram ads", "facebook ads", "google ads", "paid", "cpc", "meta"].some(k => l.includes(k))) return "Tráfego Pago";
  return "Orgânico";
}
function fmt(v: number) { return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
function fmtNum(v: number) { return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v); }
function isPaidTraffic(value?: string) { return normalizeOrigin(value || "") === "Tráfego Pago"; }
function campaignKey(row: { meta_campaign_id?: string; utm_campaign?: string }) {
  return row.meta_campaign_id?.trim() || row.utm_campaign?.trim().toLocaleLowerCase("pt-BR") || "__paid__";
}

function getDateRange(period: string, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date();
  const toStr = (d: Date) => d.toISOString().slice(0, 10);
  if (period === "custom" && customFrom && customTo) return { from: customFrom, to: customTo };
  if (period === "today") { const t = toStr(now); return { from: t, to: t }; }
  if (period === "7d") { const d = new Date(now); d.setDate(d.getDate() - 7); return { from: toStr(d), to: toStr(now) }; }
  if (period === "14d") { const d = new Date(now); d.setDate(d.getDate() - 14); return { from: toStr(d), to: toStr(now) }; }
  if (period === "90d") { const d = new Date(now); d.setDate(d.getDate() - 90); return { from: toStr(d), to: toStr(now) }; }
  if (period === "365d") { const d = new Date(now); d.setDate(d.getDate() - 365); return { from: toStr(d), to: toStr(now) }; }
  const d = new Date(now); d.setDate(d.getDate() - 30); return { from: toStr(d), to: toStr(now) };
}

async function callWindsorInsights(connector: "instagram" | "facebook", action: string, params: { dateFrom?: string; dateTo?: string } = {}) {
  const apiKey = localStorage.getItem("windsor_api_key") || "";
  if (!apiKey) throw new Error("API key não configurada");

  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/instagram-insights`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${session?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify({ connector, action, apiKey, ...params }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const detail = json?.detail || json?.error || "";
    throw new Error(`Windsor.ai erro ${res.status}${detail ? ": " + String(detail).slice(0, 180) : ""}`);
  }
  const json = await res.json();
  return json.data || json.result || [];
}

const callInstagramInsights = (action: string, params: { dateFrom?: string; dateTo?: string } = {}) =>
  callWindsorInsights("instagram", action, params);

const callMetaAdsInsights = (params: { dateFrom?: string; dateTo?: string } = {}) =>
  callWindsorInsights("facebook", "campaigns", params);

// ─── Animation variants ───────────────────────────────────────────────────────
const cardContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.055, delayChildren: 0.05 } },
};
const cardItem = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 380, damping: 28 } },
};
const tabVariants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 340, damping: 28 } },
  exit: { opacity: 0, y: -4, transition: { duration: 0.15 } },
};

// ─── Tab pill component ───────────────────────────────────────────────────────
function TabPill({ label, icon, active, onClick }: { label: string; icon: React.ReactNode; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap"
      style={{
        background: active ? "var(--fc-primary)" : "var(--fc-surface)",
        color: active ? "#fff" : "var(--fc-text-500)",
        border: `1px solid ${active ? "var(--fc-primary)" : "var(--fc-border)"}`,
        boxShadow: active ? "0 2px 8px var(--fc-primary)40" : "none",
      }}
    >
      {icon}
      {label}
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── OVERVIEW TAB (attribution analytics) ─────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
function OverviewTab() {
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [period, setPeriod] = useState("30d");
  const [originFilter, setOriginFilter] = useState("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [adSpend, setAdSpend] = useState(0);

  useEffect(() => {
    const load = async () => {
      const [v, c, cl] = await Promise.all([
        supabase.from("visits").select("id, client_name, client_phone, lead_source, visit_date, status, client_id, created_at").order("visit_date"),
        supabase.from("contracts").select("id, client_id, source, status, total_value, deposit_value, payment_status, event_date, created_at"),
        supabase.from("clients").select("id, name, utm_source"),
      ]);
      setVisits((v.data as any[]) || []);
      setContracts((c.data as any[]) || []);
      setClients((cl.data as any[]) || []);
    };
    load();
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, []);

  const { from, to } = useMemo(() => getDateRange(period, customFrom, customTo), [period, customFrom, customTo]);

  const filteredVisits = useMemo(() => {
    let list = visits.filter(v => v.visit_date >= from && v.visit_date <= to && v.status !== "Cancelada");
    if (originFilter !== "all") list = list.filter(v => normalizeOrigin(v.lead_source) === originFilter);
    return list;
  }, [visits, from, to, originFilter]);

  const filteredContracts = useMemo(() => {
    const clientMap = Object.fromEntries(clients.map(c => [c.id, c]));
    let list = contracts.filter(c => {
      const d = (c.created_at || c.event_date || "").slice(0, 10);
      return d >= from && d <= to && c.status !== "cancelled";
    });
    const resolvedList = list.map(c => ({
      ...c,
      source: c.source && c.source !== "visita" ? c.source : (clientMap[c.client_id]?.utm_source || "Orgânico"),
    }));
    if (originFilter !== "all") return resolvedList.filter(c => normalizeOrigin(c.source) === originFilter);
    return resolvedList;
  }, [contracts, clients, from, to, originFilter]);

  const paidContracts = useMemo(() => filteredContracts.filter(c => c.payment_status === "deposit_paid" || c.payment_status === "paid_full"), [filteredContracts]);

  const totalLeads = filteredVisits.length;
  const totalContracts = filteredContracts.length;
  const totalRevenue = paidContracts.reduce((s, c) => s + Number(c.deposit_value), 0);
  const conversionRate = totalLeads > 0 ? Math.round((totalContracts / totalLeads) * 100) : 0;

  const byOrigin = useMemo(() => {
    const map: Record<string, { leads: number; contracts: number; revenue: number; paid: number }> = {
      "Orgânico": { leads: 0, contracts: 0, revenue: 0, paid: 0 },
      "Tráfego Pago": { leads: 0, contracts: 0, revenue: 0, paid: 0 },
    };
    filteredVisits.forEach(v => { map[normalizeOrigin(v.lead_source)].leads++; });
    filteredContracts.forEach(c => { map[normalizeOrigin(c.source)].contracts++; });
    paidContracts.forEach(c => { map[normalizeOrigin(c.source)].revenue += Number(c.deposit_value); map[normalizeOrigin(c.source)].paid++; });
    return map;
  }, [filteredVisits, filteredContracts, paidContracts]);

  const chartData = useMemo(() => {
    const months: Record<string, { month: string; Orgânico: number; "Tráfego Pago": number }> = {};
    paidContracts.forEach(c => {
      const m = (c.created_at || c.event_date || "").slice(0, 7);
      if (!months[m]) months[m] = { month: m, "Orgânico": 0, "Tráfego Pago": 0 };
      months[m][normalizeOrigin(c.source)] += Number(c.deposit_value);
    });
    return Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).map(m => ({
      ...m,
      month: m.month.split("-").reverse().join("/"),
    }));
  }, [paidContracts]);

  const funnel = useMemo(() => {
    const uniqueClients = new Set(filteredVisits.map(v => v.client_id).filter(Boolean));
    const paidClientsCount = paidContracts.length;
    return {
      visits: totalLeads,
      clients: uniqueClients.size,
      contracts: totalContracts,
      paid: paidClientsCount,
      visitToClient: totalLeads > 0 ? Math.round((uniqueClients.size / totalLeads) * 100) : 0,
      clientToContract: uniqueClients.size > 0 ? Math.round((totalContracts / uniqueClients.size) * 100) : 0,
      contractToPaid: totalContracts > 0 ? Math.round((paidClientsCount / totalContracts) * 100) : 0,
    };
  }, [filteredVisits, filteredContracts, paidContracts, totalLeads, totalContracts]);

  const tableData = useMemo(() => {
    const clientMap = Object.fromEntries(clients.map(c => [c.id, c]));
    return filteredVisits.map(v => {
      const contract = contracts.find(c => c.client_id === v.client_id && c.status !== "cancelled");
      return {
        name: v.client_name,
        origin: normalizeOrigin(v.lead_source),
        visitDate: v.visit_date,
        hasContract: !!contract,
        paid: contract ? (contract.payment_status === "deposit_paid" || contract.payment_status === "paid_full") : false,
        value: contract ? Number(contract.deposit_value) : 0,
      };
    });
  }, [filteredVisits, contracts, clients]);

  const paidRevenue = byOrigin["Tráfego Pago"].revenue;
  const roi = adSpend > 0 ? (((paidRevenue - adSpend) / adSpend) * 100).toFixed(0) : null;

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div className="grid gap-1.5">
          <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Período</Label>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-[140px] h-9 rounded-lg text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Hoje</SelectItem>
              <SelectItem value="7d">7 dias</SelectItem>
              <SelectItem value="30d">30 dias</SelectItem>
              <SelectItem value="90d">90 dias</SelectItem>
              <SelectItem value="custom">Personalizado</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {period === "custom" && (
          <>
            <div className="grid gap-1.5">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">De</Label>
              <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9 w-[150px] rounded-lg text-sm" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Até</Label>
              <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9 w-[150px] rounded-lg text-sm" />
            </div>
          </>
        )}
        <div className="grid gap-1.5">
          <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Origem</Label>
          <Select value={originFilter} onValueChange={setOriginFilter}>
            <SelectTrigger className="w-[150px] h-9 rounded-lg text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              <SelectItem value="Orgânico">Orgânico</SelectItem>
              <SelectItem value="Tráfego Pago">Tráfego Pago</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* KPI Cards */}
      <motion.div className="grid grid-cols-2 md:grid-cols-4 gap-3" initial="hidden" animate="show" variants={cardContainer}>
        {[
          { label: "Total de Leads", value: totalLeads, icon: Users, iconColor: "var(--fc-primary)", iconBg: "var(--fc-primary-lt)" },
          { label: "Contratos Fechados", value: totalContracts, icon: FileText, iconColor: "#16A34A", iconBg: "#ECFDF3" },
          { label: "Faturamento (Sinal)", value: fmt(totalRevenue), icon: DollarSign, iconColor: "#D97706", iconBg: "#FFFAEB" },
          { label: "Conversão", value: `${conversionRate}%`, icon: TrendingUp, iconColor: "#7C3AED", iconBg: "#F5F3FF" },
        ].map((card) => (
          <motion.div key={card.label} variants={cardItem} whileHover={{ y: -4, transition: { type: "spring", stiffness: 400, damping: 17 } }}
            className="rounded-[22px] border p-4 cursor-default" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "var(--fc-text-400)" }}>{card.label}</span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: card.iconBg, color: card.iconColor }}>
                <card.icon size={16} />
              </span>
            </div>
            <p className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fc-text-900)" }}>{card.value}</p>
          </motion.div>
        ))}
      </motion.div>

      {/* Origin comparison */}
      <div className="grid md:grid-cols-2 gap-4">
        {(["Orgânico", "Tráfego Pago"] as const).map((origin) => {
          const d = byOrigin[origin];
          const conv = d.leads > 0 ? Math.round((d.contracts / d.leads) * 100) : 0;
          const isOrganic = origin === "Orgânico";
          return (
            <div key={origin} className={`rounded-xl border-2 p-5 space-y-4 ${isOrganic ? "border-success/30 bg-success/5" : "border-primary/30 bg-primary/5"}`}>
              <div className="flex items-center gap-2">
                <div className={`h-3 w-3 rounded-full ${isOrganic ? "bg-success" : "bg-primary"}`} />
                <h3 className="font-display font-semibold text-lg">{origin}</h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Leads", value: d.leads },
                  { label: "Contratos", value: d.contracts },
                  { label: "Faturamento", value: fmt(d.revenue) },
                  { label: "Conversão", value: `${conv}%` },
                ].map(item => (
                  <div key={item.label} className="rounded-lg bg-card border border-border p-3 text-center">
                    <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{item.label}</p>
                    <p className="text-xl font-bold mt-1">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Funnel */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="font-display font-semibold text-lg mb-4">Funil de Conversão</h3>
        <div className="flex flex-col items-center gap-1">
          {[
            { label: "Visitas", count: funnel.visits, rate: null, color: "bg-primary" },
            { label: "Clientes", count: funnel.clients, rate: funnel.visitToClient, color: "bg-accent" },
            { label: "Contratos", count: funnel.contracts, rate: funnel.clientToContract, color: "bg-success" },
            { label: "Pagamentos", count: funnel.paid, rate: funnel.contractToPaid, color: "bg-warning" },
          ].map((step, i) => (
            <div key={step.label} className="w-full flex flex-col items-center">
              {step.rate !== null && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground my-1">
                  <ArrowDown size={12} /> {step.rate}%
                </div>
              )}
              <div className={`${step.color} rounded-lg py-3 text-center transition-all`} style={{ width: `${Math.max(100 - i * 15, 30)}%` }}>
                <span className="text-sm font-semibold text-white drop-shadow-sm">{step.label}: {step.count}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="font-display font-semibold text-lg mb-4">Faturamento por Origem</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" tickFormatter={v => `R$${(v / 1000).toFixed(0)}k`} />
              <Tooltip formatter={(v: number) => fmt(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 13 }} />
              <Legend />
              <Bar dataKey="Orgânico" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Tráfego Pago" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* ROI */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="font-display font-semibold text-lg mb-4">Cálculo de ROI — Tráfego Pago</h3>
        <div className="grid sm:grid-cols-3 gap-4 items-end">
          <div className="grid gap-1.5">
            <Label className="text-xs font-medium text-muted-foreground">Investimento em Ads (R$)</Label>
            <Input type="number" min={0} step={100} value={adSpend || ""} onChange={e => setAdSpend(Number(e.target.value) || 0)} placeholder="Ex: 2000" className="rounded-lg h-10" />
          </div>
          <div className="rounded-lg bg-secondary/50 border border-border p-3 text-center">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Retorno Tráfego Pago</p>
            <p className="text-lg font-bold mt-1">{fmt(paidRevenue)}</p>
          </div>
          <div className="rounded-lg bg-secondary/50 border border-border p-3 text-center">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">ROI</p>
            <p className={`text-xl font-bold mt-1 ${roi && Number(roi) > 0 ? "text-success" : roi && Number(roi) < 0 ? "text-destructive" : ""}`}>
              {roi !== null ? `${roi}%` : "—"}
            </p>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <div className="p-4 border-b border-border"><h3 className="font-display font-semibold text-lg">Detalhamento por Lead</h3></div>
        <table className="table-premium">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Origem</th>
              <th className="hidden sm:table-cell">Data da Visita</th>
              <th>Contrato?</th>
              <th>Pagou?</th>
              <th className="text-right hidden md:table-cell">Valor</th>
            </tr>
          </thead>
          <tbody>
            {tableData.length === 0 ? (
              <tr><td colSpan={6} className="!py-12 text-center text-muted-foreground">Nenhum lead encontrado no período</td></tr>
            ) : tableData.slice(0, 50).map((row, i) => (
              <tr key={i}>
                <td className="font-medium text-sm">{row.name}</td>
                <td>
                  <span className={`inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full ${row.origin === "Tráfego Pago" ? "bg-primary/15 text-primary" : "bg-success/15 text-success"}`}>
                    {row.origin}
                  </span>
                </td>
                <td className="hidden sm:table-cell text-muted-foreground text-sm tabular-nums">{row.visitDate.split("-").reverse().join("/")}</td>
                <td><Badge variant={row.hasContract ? "default" : "secondary"} className="text-[11px]">{row.hasContract ? "Sim" : "Não"}</Badge></td>
                <td><Badge variant={row.paid ? "default" : "secondary"} className={`text-[11px] ${row.paid ? "bg-success text-success-foreground" : ""}`}>{row.paid ? "Sim" : "Não"}</Badge></td>
                <td className="text-right hidden md:table-cell font-semibold tabular-nums text-sm">{row.value > 0 ? fmt(row.value) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── INSTAGRAM TAB ────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
function InstagramTab() {
  const [apiKey, setApiKey] = useState(() => getCachedWindsorKey());
  const [period, setPeriod] = useState("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [profile, setProfile] = useState<IgProfile | null>(null);
  const [daily, setDaily] = useState<IgDaily[]>([]);
  const [posts, setPosts] = useState<IgPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postsView, setPostsView] = useState<"grid" | "list">("grid");
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const { from: dateFrom, to: dateTo } = useMemo(() => getDateRange(period, customFrom, customTo), [period, customFrom, customTo]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileData, dailyData, postsData] = await Promise.all([
        callInstagramInsights("profile"),
        callInstagramInsights("daily", { dateFrom, dateTo }),
        callInstagramInsights("posts", { dateFrom, dateTo }),
      ]);
      setProfile(profileData[0] || null);
      setDaily(dailyData.sort((a: IgDaily, b: IgDaily) => a.date.localeCompare(b.date)));
      setPosts(postsData.sort((a: IgPost, b: IgPost) => b.timestamp.localeCompare(a.timestamp)));
      setLastSync(new Date());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    if (apiKey) fetchAll();
  }, [apiKey, fetchAll]);

  // Rehydrate key from Supabase (survives localStorage eviction on mobile)
  useEffect(() => {
    loadWindsorKey().then((k) => { if (k) setApiKey(k); });
  }, []);

  const totalsPeriod = useMemo(() => ({
    views: daily.reduce((s, d) => s + (d.views || 0), 0),
    reach: daily.reduce((s, d) => s + (d.reach_1d || 0), 0),
    likes: daily.reduce((s, d) => s + (d.likes || 0), 0),
    newFollowers: daily.reduce((s, d) => s + (d.follower_count_1d || 0), 0),
    interactions: daily.reduce((s, d) => s + (d.total_interactions || 0), 0),
  }), [daily]);

  const chartData = useMemo(() => daily.map(d => ({
    date: d.date.slice(5).replace("-", "/"),
    Visualizações: d.views,
    Interações: d.total_interactions,
    Alcance: d.reach_1d,
  })), [daily]);

  // ─── Not configured state
  if (!apiKey) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-md mx-auto py-12 space-y-6 text-center">
        <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center mx-auto shadow-lg">
          <Instagram size={36} className="text-white" />
        </div>
        <div>
          <h2 className="text-xl font-bold" style={{ color: "var(--fc-text-900)" }}>Instagram não conectado</h2>
          <p className="text-sm mt-2" style={{ color: "var(--fc-text-500)" }}>
            Configure a chave de API do Windsor.ai em <strong>Configurações → Integrações</strong> para ver as métricas do <strong>@espacolamonie</strong>.
          </p>
        </div>
        <Link
          to="/admin/settings?tab=integrations"
          className="inline-flex items-center justify-center gap-2 px-5 h-11 rounded-lg font-semibold text-sm text-white"
          style={{ background: "var(--fc-primary)" }}
        >
          <Settings2 size={16} /> Ir para Integrações
        </Link>
      </motion.div>
    );
  }

  // ─── Error state
  if (error && !loading) {
    return (
      <div className="max-w-md mx-auto py-12 text-center space-y-4">
        <AlertCircle size={40} className="mx-auto text-destructive" />
        <h2 className="font-semibold" style={{ color: "var(--fc-text-900)" }}>Erro ao carregar dados</h2>
        <p className="text-sm" style={{ color: "var(--fc-text-500)" }}>{error}</p>
        <div className="flex gap-2 justify-center">
          <button onClick={fetchAll} className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: "var(--fc-primary)", color: "#fff", border: "none", cursor: "pointer" }}>
            <RefreshCw size={14} /> Tentar novamente
          </button>
          <button onClick={() => { clearWindsorKey(); setApiKey(""); setError(null); }}
            className="px-4 py-2 rounded-lg text-sm font-semibold border border-border bg-card">
            Reconfigurar API Key
          </button>
        </div>
      </div>
    );
  }

  // ─── Loading skeleton
  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-28 rounded-2xl bg-muted" />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[...Array(5)].map((_, i) => <div key={i} className="h-24 rounded-xl bg-muted" />)}
        </div>
        <div className="h-64 rounded-xl bg-muted" />
        <div className="grid grid-cols-3 md:grid-cols-4 gap-3">
          {[...Array(8)].map((_, i) => <div key={i} className="aspect-square rounded-xl bg-muted" />)}
        </div>
      </div>
    );
  }

  return (
    <motion.div className="space-y-6" initial="hidden" animate="show" variants={cardContainer}>
      {/* Profile header */}
      {profile && (
        <motion.div variants={cardItem} className="rounded-2xl border p-5 flex flex-col sm:flex-row items-center sm:items-start gap-5"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center shrink-0 shadow-md">
            <Instagram size={32} className="text-white" />
          </div>
          <div className="flex-1 min-w-0 text-center sm:text-left">
            <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
              <h2 className="text-lg font-bold" style={{ color: "var(--fc-text-900)" }}>{profile.name}</h2>
              <a href={`https://instagram.com/${profile.username}`} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full"
                style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)", textDecoration: "none" }}>
                @{profile.username} <ExternalLink size={10} />
              </a>
            </div>
            <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fc-text-500)" }}>{profile.biography}</p>
            <div className="flex items-center gap-6 mt-3 justify-center sm:justify-start">
              <div className="text-center">
                <p className="text-xl font-extrabold" style={{ color: "var(--fc-text-900)" }}>{profile.followers_count?.toLocaleString("pt-BR")}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--fc-text-400)" }}>Seguidores</p>
              </div>
              <div className="text-center">
                <p className="text-xl font-extrabold" style={{ color: "var(--fc-text-900)" }}>{profile.media_count}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--fc-text-400)" }}>Posts</p>
              </div>
            </div>
          </div>
          <div className="flex gap-2 items-center shrink-0">
            <button onClick={fetchAll} className="p-2 rounded-lg border border-border hover:bg-muted transition-colors" title="Atualizar">
              <RefreshCw size={14} />
            </button>
            <button onClick={() => { clearWindsorKey(); setApiKey(""); }}
              className="p-2 rounded-lg border border-border hover:bg-muted transition-colors" title="Reconfigurar API Key">
              <Settings2 size={14} />
            </button>
          </div>
        </motion.div>
      )}

      <motion.div variants={cardItem} className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div className="grid gap-1.5">
          <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Período</Label>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-[150px] h-9 rounded-lg text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Hoje</SelectItem>
              <SelectItem value="7d">7 dias</SelectItem>
              <SelectItem value="14d">2 semanas</SelectItem>
              <SelectItem value="30d">30 dias</SelectItem>
              <SelectItem value="90d">90 dias</SelectItem>
              <SelectItem value="365d">1 ano</SelectItem>
              <SelectItem value="custom">Escolher data</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {period === "custom" && (
          <>
            <div className="grid gap-1.5">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">De</Label>
              <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9 w-[150px] rounded-lg text-sm" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Até</Label>
              <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9 w-[150px] rounded-lg text-sm" />
            </div>
          </>
        )}
        <div className="flex items-center gap-2 ml-auto">
          {lastSync && (
            <span className="text-[11px] text-muted-foreground whitespace-nowrap">
              Atualizado {lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <button onClick={fetchAll} disabled={loading} className="h-9 px-3 rounded-lg border border-border text-sm font-semibold hover:bg-muted transition-colors">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </motion.div>

      {/* KPI cards */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--fc-text-400)" }}>
          {dateFrom.split("-").reverse().join("/")} até {dateTo.split("-").reverse().join("/")}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: "Visualizações", value: fmtNum(totalsPeriod.views), icon: Eye, color: "#7C3AED", bg: "#F5F3FF" },
            { label: "Alcance", value: fmtNum(totalsPeriod.reach), icon: BarChart3, color: "#0EA5E9", bg: "#F0F9FF" },
            { label: "Curtidas", value: fmtNum(totalsPeriod.likes), icon: Heart, color: "#E11D48", bg: "#FFF1F2" },
            { label: "Interações", value: fmtNum(totalsPeriod.interactions), icon: MessageCircle, color: "#D97706", bg: "#FFFAEB" },
            { label: "Novos seguidores", value: `+${fmtNum(totalsPeriod.newFollowers)}`, icon: UserPlus, color: "#16A34A", bg: "#ECFDF3" },
          ].map(card => (
            <motion.div key={card.label} variants={cardItem} whileHover={{ y: -3, transition: { type: "spring", stiffness: 400, damping: 17 } }}
              className="rounded-xl border p-3 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
              <div className="w-9 h-9 rounded-xl flex items-center justify-center mx-auto mb-2" style={{ background: card.bg, color: card.color }}>
                <card.icon size={16} />
              </div>
              <p className="text-xl font-extrabold" style={{ color: "var(--fc-text-900)" }}>{card.value}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider mt-0.5" style={{ color: "var(--fc-text-400)" }}>{card.label}</p>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Engagement trend chart */}
      {chartData.length > 0 && (
        <motion.div variants={cardItem} className="rounded-xl border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
          <h3 className="font-display font-semibold text-base mb-4" style={{ color: "var(--fc-text-900)" }}>Tendência de Engajamento</h3>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))"
                tickFormatter={(v, i) => i % 5 === 0 ? v : ""} />
              <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickFormatter={fmtNum} />
              <Tooltip formatter={(v: number) => fmtNum(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
              <Legend />
              <Line type="monotone" dataKey="Visualizações" stroke="#7C3AED" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="Interações" stroke="#E11D48" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="Alcance" stroke="#0EA5E9" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </motion.div>
      )}

      {/* Recent posts */}
      {posts.length > 0 && (
        <motion.div variants={cardItem}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-semibold text-base" style={{ color: "var(--fc-text-900)" }}>
              Posts Recentes <span className="text-sm font-normal text-muted-foreground">({posts.length})</span>
            </h3>
            <div className="flex gap-1">
              <button onClick={() => setPostsView("grid")} className="p-1.5 rounded-lg border transition-colors"
                style={{ background: postsView === "grid" ? "var(--fc-primary)" : "var(--fc-surface)", borderColor: "var(--fc-border)", color: postsView === "grid" ? "#fff" : "var(--fc-text-500)" }}>
                <LayoutGrid size={14} />
              </button>
              <button onClick={() => setPostsView("list")} className="p-1.5 rounded-lg border transition-colors"
                style={{ background: postsView === "list" ? "var(--fc-primary)" : "var(--fc-surface)", borderColor: "var(--fc-border)", color: postsView === "list" ? "#fff" : "var(--fc-text-500)" }}>
                <BarChart3 size={14} />
              </button>
            </div>
          </div>

          {postsView === "grid" ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {posts.slice(0, 12).map(post => {
                const thumb = post.media_thumbnail_url || post.media_url;
                const isVideo = post.media_type === "REELS" || post.media_type === "VIDEO";
                return (
                  <a key={post.media_id} href={post.media_permalink} target="_blank" rel="noopener noreferrer"
                    className="group relative aspect-square rounded-xl overflow-hidden block"
                    style={{ background: "var(--fc-bg)" }}>
                    {thumb ? (
                      <img src={thumb} alt="" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ background: "var(--fc-bg)" }}>
                        <ImageIcon size={20} style={{ color: "var(--fc-text-300)" }} />
                      </div>
                    )}
                    {isVideo && (
                      <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center">
                        <Play size={10} className="text-white ml-0.5" fill="white" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                      <div className="text-white text-center">
                        <div className="flex items-center gap-2 text-xs font-semibold justify-center">
                          <Heart size={12} fill="white" /> {post.media_like_count}
                          <MessageCircle size={12} fill="white" /> {post.media_comments_count}
                        </div>
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Post</th>
                    <th className="hidden sm:table-cell">Tipo</th>
                    <th>Curtidas</th>
                    <th>Comentários</th>
                    <th className="hidden md:table-cell">Engajamento</th>
                    <th className="hidden md:table-cell text-right">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.slice(0, 20).map(post => {
                    const thumb = post.media_thumbnail_url || post.media_url;
                    const isVideo = post.media_type === "REELS" || post.media_type === "VIDEO";
                    const d = new Date(post.timestamp);
                    return (
                      <tr key={post.media_id}>
                        <td>
                          <a href={post.media_permalink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 relative" style={{ background: "var(--fc-bg)" }}>
                              {thumb ? <img src={thumb} alt="" className="w-full h-full object-cover" /> : <ImageIcon size={16} style={{ color: "var(--fc-text-300)", margin: "auto" }} />}
                              {isVideo && <div className="absolute inset-0 flex items-center justify-center bg-black/30"><Play size={8} className="text-white" fill="white" /></div>}
                            </div>
                            <span className="text-xs font-medium line-clamp-2 max-w-[160px]" style={{ color: "var(--fc-text-700)" }}>
                              {post.media_caption?.slice(0, 80) || "—"}
                            </span>
                          </a>
                        </td>
                        <td className="hidden sm:table-cell">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ background: isVideo ? "var(--fc-primary-lt)" : "hsl(var(--secondary))", color: isVideo ? "var(--fc-primary)" : "var(--fc-text-600)" }}>
                            {post.media_type === "CAROUSEL_ALBUM" ? "Carrossel" : post.media_type === "REELS" ? "Reel" : post.media_type === "IMAGE" ? "Foto" : post.media_type}
                          </span>
                        </td>
                        <td className="tabular-nums text-sm font-semibold">
                          <span className="flex items-center gap-1"><Heart size={12} style={{ color: "#E11D48" }} /> {post.media_like_count}</span>
                        </td>
                        <td className="tabular-nums text-sm font-semibold">
                          <span className="flex items-center gap-1"><MessageCircle size={12} style={{ color: "#0EA5E9" }} /> {post.media_comments_count}</span>
                        </td>
                        <td className="hidden md:table-cell tabular-nums text-sm">{post.media_engagement}</td>
                        <td className="hidden md:table-cell text-right text-sm text-muted-foreground tabular-nums">
                          {format(d, "dd/MM/yy", { locale: ptBR })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </motion.div>
      )}
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── CAMPAIGNS TAB ────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
export function CampaignsTab() {
  const [apiKey, setApiKey] = useState(() => getCachedWindsorKey());
  const [period, setPeriod] = useState("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [rows, setRows] = useState<MetaCampaignRow[]>([]);
  const [crmClients, setCrmClients] = useState<CampaignClientRow[]>([]);
  const [crmVisits, setCrmVisits] = useState<CampaignVisitRow[]>([]);
  const [crmContracts, setCrmContracts] = useState<CampaignContractRow[]>([]);
  const [crmPayments, setCrmPayments] = useState<CampaignPaymentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const { from: dateFrom, to: dateTo } = useMemo(() => getDateRange(period, customFrom, customTo), [period, customFrom, customTo]);

  const toNumber = (value: unknown) => Number(value || 0);

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, clientsRes, visitsRes, contractsRes, paymentsRes] = await Promise.all([
        callMetaAdsInsights({ dateFrom, dateTo }),
        supabase.from("clients").select("id, utm_source, utm_campaign, meta_campaign_id, created_at").gte("created_at", `${dateFrom}T00:00:00`).lte("created_at", `${dateTo}T23:59:59`),
        supabase.from("visits").select("id, client_id, lead_source, utm_campaign, meta_campaign_id, visit_date, status").gte("visit_date", dateFrom).lte("visit_date", dateTo),
        supabase.from("contracts").select("id, client_id, source, utm_source, utm_campaign, meta_campaign_id, status, total_value, created_at"),
        supabase.from("payments").select("contract_id, amount, date").gte("date", dateFrom).lte("date", dateTo),
      ]);
      setRows(data);
      setCrmClients(((clientsRes.data as any[]) || []).filter(c => isPaidTraffic(c.utm_source)));
      setCrmVisits(((visitsRes.data as any[]) || []).filter(v => isPaidTraffic(v.lead_source) && v.status !== "Cancelada"));
      setCrmContracts(((contractsRes.data as any[]) || []).filter(c => c.status !== "cancelled" && isPaidTraffic(c.source || c.utm_source)));
      setCrmPayments((paymentsRes.data as any[]) || []);
      setLastSync(new Date());
    } catch (e: any) {
      setError(e.message || "Erro ao carregar Meta Ads");
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    if (apiKey) fetchCampaigns();
  }, [apiKey, fetchCampaigns]);

  // Rehydrate key from Supabase (survives localStorage eviction on mobile)
  useEffect(() => {
    loadWindsorKey().then((k) => { if (k) setApiKey(k); });
  }, []);

  const totals = useMemo(() => rows.reduce((acc, row) => {
    acc.spend += toNumber(row.spend);
    acc.impressions += toNumber(row.impressions);
    acc.reach += toNumber(row.reach);
    acc.clicks += toNumber(row.clicks || row.inline_link_clicks);
    acc.leads += toNumber(row.actions_lead || row.unique_actions_lead);
    return acc;
  }, { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0 }), [rows]);

  const cpc = totals.clicks > 0 ? totals.spend / totals.clicks : 0;
  const ctr = totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0;

  const byCampaign = useMemo(() => {
    type CampaignMetric = {
      key: string; campaign: string; spend: number; impressions: number; reach: number; clicks: number; metaLeads: number;
      crmClients: number; visits: number; contracts: number; contracted: number; received: number;
    };
    const map = new Map<string, CampaignMetric>();
    const empty = (key: string, campaign: string): CampaignMetric => ({
      key, campaign, spend: 0, impressions: 0, reach: 0, clicks: 0, metaLeads: 0,
      crmClients: 0, visits: 0, contracts: 0, contracted: 0, received: 0,
    });
    for (const row of rows) {
      const key = row.campaign_id?.trim() || row.campaign?.trim().toLocaleLowerCase("pt-BR") || "Campanha sem nome";
      const item = map.get(key) || empty(key, row.campaign || row.campaign_id || "Campanha sem nome");
      item.spend += toNumber(row.spend);
      item.impressions += toNumber(row.impressions);
      item.reach += toNumber(row.reach);
      item.clicks += toNumber(row.clicks || row.inline_link_clicks);
      item.metaLeads += toNumber(row.actions_lead || row.unique_actions_lead);
      map.set(key, item);
    }
    for (const client of crmClients) {
      const key = campaignKey(client);
      const item = map.get(key) || empty(key, client.utm_campaign || "Tráfego pago sem campanha informada");
      item.crmClients++;
      map.set(key, item);
    }
    for (const visit of crmVisits) {
      const key = campaignKey(visit);
      const item = map.get(key) || empty(key, visit.utm_campaign || "Tráfego pago sem campanha informada");
      item.visits++;
      map.set(key, item);
    }
    const contractById = new Map<string, CampaignMetric>();
    for (const contract of crmContracts) {
      const key = campaignKey(contract);
      const item = map.get(key) || empty(key, contract.utm_campaign || "Tráfego pago sem campanha informada");
      const contractDate = contract.created_at.slice(0, 10);
      if (contractDate >= dateFrom && contractDate <= dateTo) {
        item.contracts++;
        item.contracted += toNumber(contract.total_value);
      }
      map.set(key, item);
      contractById.set(contract.id, item);
    }
    for (const payment of crmPayments) {
      const item = contractById.get(payment.contract_id);
      if (item) item.received += toNumber(payment.amount);
    }
    return [...map.values()].sort((a, b) => b.contracted - a.contracted || b.spend - a.spend);
  }, [rows, crmClients, crmVisits, crmContracts, crmPayments, dateFrom, dateTo]);

  const crmTotals = useMemo(() => byCampaign.reduce((acc, row) => {
    acc.clients += row.crmClients;
    acc.visits += row.visits;
    acc.contracts += row.contracts;
    acc.contracted += row.contracted;
    acc.received += row.received;
    return acc;
  }, { clients: 0, visits: 0, contracts: 0, contracted: 0, received: 0 }), [byCampaign]);
  const conversion = crmTotals.clients > 0 ? (crmTotals.contracts / crmTotals.clients) * 100 : 0;
  const clickToClientConversion = totals.clicks > 0 ? (crmTotals.clients / totals.clicks) * 100 : 0;
  const cac = crmTotals.contracts > 0 ? totals.spend / crmTotals.contracts : 0;
  const roasContracted = totals.spend > 0 ? crmTotals.contracted / totals.spend : 0;
  const roasReceived = totals.spend > 0 ? crmTotals.received / totals.spend : 0;
  const receivedAfterAds = crmTotals.received - totals.spend;

  const chartData = useMemo(() => {
    const map = new Map<string, { date: string; Gasto: number; Cliques: number; Leads: number }>();
    for (const row of rows) {
      const key = (row.date || "").slice(0, 10);
      if (!key) continue;
      const item = map.get(key) || { date: key.slice(5).replace("-", "/"), Gasto: 0, Cliques: 0, Leads: 0 };
      item.Gasto += toNumber(row.spend);
      item.Cliques += toNumber(row.clicks || row.inline_link_clicks);
      item.Leads += toNumber(row.actions_lead || row.unique_actions_lead);
      map.set(key, item);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, value]) => value);
  }, [rows]);

  if (!apiKey) {
    return (
      <motion.div className="space-y-6 max-w-xl" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="rounded-2xl border p-6 space-y-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shrink-0 shadow-md">
              <Megaphone size={24} className="text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold" style={{ color: "var(--fc-text-900)" }}>Meta Ads não conectado</h3>
              <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>
                Configure a chave de API do Windsor.ai em <strong>Configurações → Integrações</strong> para ver as campanhas.
              </p>
            </div>
          </div>
          <Link
            to="/admin/settings?tab=integrations"
            className="inline-flex items-center gap-2 px-5 h-11 rounded-lg font-semibold text-sm text-white"
            style={{ background: "var(--fc-primary)" }}
          >
            <Settings2 size={16} /> Ir para Integrações
          </Link>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div className="space-y-6" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div className="grid gap-1.5">
          <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Período</Label>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-[150px] h-9 rounded-lg text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Hoje</SelectItem>
              <SelectItem value="7d">7 dias</SelectItem>
              <SelectItem value="14d">2 semanas</SelectItem>
              <SelectItem value="30d">30 dias</SelectItem>
              <SelectItem value="90d">90 dias</SelectItem>
              <SelectItem value="365d">1 ano</SelectItem>
              <SelectItem value="custom">Escolher data</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {period === "custom" && (
          <>
            <div className="grid gap-1.5">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">De</Label>
              <Input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="h-9 w-[150px] rounded-lg text-sm" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Até</Label>
              <Input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="h-9 w-[150px] rounded-lg text-sm" />
            </div>
          </>
        )}
        {lastSync && (
          <span className="text-[11px] text-muted-foreground whitespace-nowrap self-center">
            Atualizado {lastSync.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
        <button onClick={fetchCampaigns} disabled={loading} className="h-9 px-3 rounded-lg border border-border text-sm font-semibold hover:bg-muted transition-colors">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
        </button>
        <button onClick={() => { clearWindsorKey(); setApiKey(""); setRows([]); }} className="h-9 px-3 rounded-lg border border-border text-xs font-semibold hover:bg-muted transition-colors">
          Trocar API key
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <div className="flex items-start gap-2">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Não consegui carregar Meta Ads.</p>
              <p className="mt-1">{error}</p>
              <a href="https://app.windsor.ai" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-2 font-semibold underline">
                <ExternalLink size={13} /> Verificar conector no Windsor.ai
              </a>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {[
          { label: "Investimento", value: fmt(totals.spend), icon: DollarSign, color: "#D97706", bg: "#FFFAEB" },
          { label: "Cliques nos anúncios", value: fmtNum(totals.clicks), icon: MousePointerIcon, color: "#D97706", bg: "#FFFAEB" },
          { label: "Clientes do tráfego", value: fmtNum(crmTotals.clients), icon: UserPlus, color: "#7C3AED", bg: "#F5F3FF" },
          { label: "Visitas agendadas", value: fmtNum(crmTotals.visits), icon: Users, color: "#0EA5E9", bg: "#F0F9FF" },
          { label: "Contratos fechados", value: fmtNum(crmTotals.contracts), icon: FileText, color: "#16A34A", bg: "#ECFDF3" },
          { label: "Valor contratado", value: fmt(crmTotals.contracted), icon: TrendingUp, color: "#16A34A", bg: "#ECFDF3" },
          { label: "Valor recebido", value: fmt(crmTotals.received), icon: DollarSign, color: "#2563EB", bg: "#EFF6FF" },
        ].map(card => (
          <div key={card.label} className="rounded-xl border p-3 text-center" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
            <div className="w-9 h-9 rounded-xl flex items-center justify-center mx-auto mb-2" style={{ background: card.bg, color: card.color }}>
              <card.icon size={16} />
            </div>
            <p className="text-xl font-extrabold" style={{ color: "var(--fc-text-900)" }}>{card.value}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider mt-0.5" style={{ color: "var(--fc-text-400)" }}>{card.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {[
          { label: "Cliques que viraram clientes", value: `${clickToClientConversion.toFixed(1)}%` },
          { label: "Conversão em contrato", value: `${conversion.toFixed(1)}%` },
          { label: "Custo por contrato", value: crmTotals.contracts > 0 ? fmt(cac) : "—" },
          { label: "Retorno contratado por R$ 1", value: totals.spend > 0 ? `${roasContracted.toFixed(2)}x` : "—" },
          { label: "Retorno recebido por R$ 1", value: totals.spend > 0 ? `${roasReceived.toFixed(2)}x` : "—" },
          { label: "Saldo recebido após anúncios", value: fmt(receivedAfterAds) },
          { label: "Saldo contratado após anúncios", value: fmt(crmTotals.contracted - totals.spend) },
        ].map(item => (
          <div key={item.label} className="rounded-xl border border-border bg-card p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{item.label}</p>
            <p className="text-lg font-bold mt-1">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
        <strong className="text-foreground">Como ler:</strong> todos os anúncios da Meta e todos os clientes marcados como tráfego pago são analisados juntos.
        O saldo recebido é o dinheiro que entrou menos os anúncios; o saldo contratado considera também valores que ainda serão recebidos.
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-64 rounded-xl bg-muted" />
          <div className="h-48 rounded-xl bg-muted" />
        </div>
      ) : rows.length === 0 && crmTotals.clients === 0 && crmTotals.visits === 0 && crmTotals.contracts === 0 && !error ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <Megaphone size={32} className="mx-auto text-muted-foreground" />
          <p className="font-semibold mt-3">Nenhum dado de tráfego pago neste período.</p>
          <p className="text-sm text-muted-foreground mt-1">Os anúncios do Windsor e os clientes marcados como tráfego pago aparecerão juntos aqui.</p>
        </div>
      ) : (
        <>
          {chartData.length > 0 && (
            <div className="rounded-xl border p-5" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
              <h3 className="font-display font-semibold text-base mb-4" style={{ color: "var(--fc-text-900)" }}>Meta Ads por dia</h3>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" tickFormatter={fmtNum} />
                  <Tooltip formatter={(v: number, name) => name === "Gasto" ? fmt(v) : fmtNum(v)} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
                  <Legend />
                  <Line type="monotone" dataKey="Gasto" stroke="#16A34A" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="Cliques" stroke="#D97706" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="Leads" stroke="#E11D48" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="rounded-xl border border-border overflow-x-auto bg-card">
            <table className="table-premium min-w-[1320px]">
              <thead>
                <tr>
                  <th>Visão</th>
                  <th className="text-right">Gasto</th>
                  <th className="text-right">Cliques</th>
                  <th className="text-right">Clientes CRM</th>
                  <th className="text-right">Visitas</th>
                  <th className="text-right">Contratos</th>
                  <th className="text-right">Conversão</th>
                  <th className="text-right">Contratado</th>
                  <th className="text-right">Recebido</th>
                  <th className="text-right">Custo/contrato</th>
                  <th className="text-right">Saldo recebido</th>
                  <th className="text-right">Retorno recebido</th>
                  <th className="text-right">Retorno contratado</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-primary/5">
                  <td className="font-bold">Tráfego pago consolidado</td>
                  <td className="text-right font-bold tabular-nums">{fmt(totals.spend)}</td>
                  <td className="text-right font-bold tabular-nums">{fmtNum(totals.clicks)}</td>
                  <td className="text-right font-bold tabular-nums">{crmTotals.clients}</td>
                  <td className="text-right font-bold tabular-nums">{crmTotals.visits}</td>
                  <td className="text-right font-bold tabular-nums">{crmTotals.contracts}</td>
                  <td className="text-right font-bold tabular-nums">{conversion.toFixed(1)}%</td>
                  <td className="text-right font-bold tabular-nums text-success">{fmt(crmTotals.contracted)}</td>
                  <td className="text-right font-bold tabular-nums">{fmt(crmTotals.received)}</td>
                  <td className="text-right font-bold tabular-nums">{crmTotals.contracts > 0 ? fmt(cac) : "—"}</td>
                  <td className={`text-right font-bold tabular-nums ${receivedAfterAds >= 0 ? "text-success" : "text-destructive"}`}>{fmt(receivedAfterAds)}</td>
                  <td className="text-right font-bold tabular-nums">{totals.spend > 0 ? `${roasReceived.toFixed(2)}x` : "—"}</td>
                  <td className="text-right font-bold tabular-nums">{totals.spend > 0 ? `${roasContracted.toFixed(2)}x` : "—"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════
export default function Marketing() {
  const [tab, setTab] = useState<"overview" | "instagram" | "campaigns">("overview");

  const tabs = [
    { id: "overview" as const, label: "Visão Geral", icon: <BarChart3 size={14} /> },
    { id: "instagram" as const, label: "Instagram", icon: <Instagram size={14} /> },
    { id: "campaigns" as const, label: "Campanhas", icon: <Megaphone size={14} /> },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      {/* Header */}
      <motion.div
        className="flex flex-wrap items-end justify-between gap-3"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 24 }}
      >
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fc-text-900)", letterSpacing: "-0.4px" }}>Marketing Hub</h1>
          <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>Desempenho por canal, Instagram e campanhas pagas</p>
        </div>
      </motion.div>

      {/* Tab navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map(t => (
          <TabPill key={t.id} label={t.label} icon={t.icon} active={tab === t.id} onClick={() => setTab(t.id)} />
        ))}
      </div>

      {/* Tab content */}
      <AnimatePresence mode="wait">
        <motion.div key={tab} variants={tabVariants} initial="initial" animate="animate" exit="exit">
          {tab === "overview" && <OverviewTab />}
          {tab === "instagram" && <InstagramTab />}
          {tab === "campaigns" && <CampaignsTab />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
