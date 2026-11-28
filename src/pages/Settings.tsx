import { useEffect, useState, type ElementType } from "react";
import { TabBar } from "@/components/ui/TabBar";
import {
  CheckCircle2, XCircle, RefreshCw, Calendar, ExternalLink,
  AlertCircle, Loader2, Building2, CreditCard, Bell, Shield,
  Save, Upload, Package, Zap, FileText, Link2, Eye, EyeOff, ClipboardCheck, Images,
  HardDrive, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { useGoogleCalendar, GoogleCalendarItem, GoogleSettings } from "@/hooks/useGoogleCalendar";
import { useSearchParams } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import CatalogSettingsTab from "@/components/CatalogSettingsTab";
import ScheduleSettingsTab from "@/components/ScheduleSettingsTab";
import MercadoPagoSettingsTab from "@/components/MercadoPagoSettingsTab";
import WebhookSimulatorTab from "@/components/WebhookSimulatorTab";
import MetaPixelSettingsTab from "@/components/MetaPixelSettingsTab";
import FinoraSettingsTab from "@/components/FinoraSettingsTab";
import ContractRulesSettingsTab from "@/components/ContractRulesSettingsTab";
import PortfolioAdmin from "@/pages/PortfolioAdmin";
import PushDeviceSettings from "@/components/PushDeviceSettings";

import { supabase } from "@/integrations/supabase/client";
import { getCachedWindsorKey, loadWindsorKey, saveWindsorKey, clearWindsorKey } from "@/lib/windsorKey";
import { getAuthUser } from "@/lib/authUser";

// ─── Masks ───
function cnpjMask(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function phoneMask(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

// ─── Company Settings Store ───
interface CompanySettings {
  company_name: string;
  cnpj: string;
  phone: string;
  email: string;
  address: string;
  default_bank: string;
  default_pix_key: string;
  default_entry_category: string;
  default_expense_category: string;
  auto_receipt: boolean;
  auto_confirm_payment: boolean;
}

const defaultSettings: CompanySettings = {
  company_name: "",
  cnpj: "",
  phone: "",
  email: "",
  address: "",
  default_bank: "",
  default_pix_key: "",
  default_entry_category: "Aluguel extra",
  default_expense_category: "Outros",
  auto_receipt: false,
  auto_confirm_payment: false,
};

async function loadCompanySettings(): Promise<CompanySettings> {
  const { data: { user } } = await getAuthUser();
  if (!user) return defaultSettings;

  const { data } = await supabase
    .from("company_settings")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!data) return defaultSettings;
  return {
    company_name: (data as any).company_name || "",
    cnpj: (data as any).cnpj || "",
    phone: (data as any).phone || "",
    email: (data as any).email || "",
    address: (data as any).address || "",
    default_bank: (data as any).default_bank || "",
    default_pix_key: (data as any).default_pix_key || "",
    default_entry_category: (data as any).default_entry_category || "Aluguel extra",
    default_expense_category: (data as any).default_expense_category || "Outros",
    auto_receipt: (data as any).auto_receipt || false,
    auto_confirm_payment: (data as any).auto_confirm_payment || false,
  };
}

async function saveCompanySettings(settings: CompanySettings): Promise<void> {
  const { data: { user } } = await getAuthUser();
  if (!user) throw new Error("Não autenticado");

  const { data: existing } = await supabase
    .from("company_settings")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  const payload = { ...settings, updated_at: new Date().toISOString() } as any;

  if (existing) {
    const { error } = await supabase
      .from("company_settings")
      .update(payload)
      .eq("id", (existing as any).id);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("company_settings")
      .insert({ user_id: user.id, ...payload });
    if (error) throw error;
  }
}

// ─── UI Helpers ───
function SectionCard({ icon: Icon, title, description, children }: {
  icon: React.ElementType;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="card-premium">
      <CardHeader className="pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Icon size={20} className="text-primary" />
          </div>
          <div>
            <CardTitle className="text-base font-display">{title}</CardTitle>
            <CardDescription className="text-xs mt-0.5">{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function SettingRow({ label, description, children }: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

type SettingsTab = "general" | "contract-rules" | "portfolio" | "catalog" | "schedule" | "mercadopago" | "webhook-sim" | "integrations";

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: ElementType }[] = [
  { id: "general",      label: "Geral",         icon: Building2 },
  { id: "contract-rules", label: "Regras",      icon: ClipboardCheck },
  { id: "portfolio",    label: "Portfólio",      icon: Images },
  { id: "catalog",      label: "Catálogo",       icon: Package },
  { id: "schedule",     label: "Horários",       icon: Calendar },
  { id: "mercadopago",  label: "Mercado Pago",   icon: CreditCard },
  { id: "integrations", label: "Integrações",    icon: Link2 },
  { id: "webhook-sim",  label: "Simulador",      icon: Zap },
];

// ─── Integrations Tab ─────────────────────────────────────────────────────────
function IntegrationsTab() {
  const [windsorKey, setWindsorKey] = useState(() => getCachedWindsorKey());
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const { toast } = useToast();

  // Rehydrate key from Supabase (survives localStorage eviction on mobile)
  useEffect(() => {
    loadWindsorKey().then((k) => { if (k) setWindsorKey(k); });
  }, []);

  const saveKey = () => {
    if (!keyInput.trim()) return;
    const trimmed = keyInput.trim();
    saveWindsorKey(trimmed);
    setWindsorKey(trimmed);
    setKeyInput("");
    toast({ title: "API Key salva", description: "Windsor.ai configurado com sucesso." });
  };

  const removeKey = () => {
    clearWindsorKey();
    setWindsorKey("");
    toast({ title: "API Key removida" });
  };

  return (
    <div className="space-y-6 stagger-fade-in">
      <div className="grid gap-6 lg:grid-cols-2">
      <SectionCard icon={Link2} title="Windsor.ai" description="Conecte dados de Instagram e campanhas">
        <div className="space-y-4">
          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">API Key</p>
              {windsorKey ? (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-success/15 text-success">Configurado</span>
              ) : (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">Não configurado</span>
              )}
            </div>
            {windsorKey ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs font-mono bg-muted rounded-lg px-3 py-2 truncate">
                    {showKey ? windsorKey : "wai_" + "•".repeat(Math.max(windsorKey.length - 4, 8))}
                  </code>
                  <button onClick={() => setShowKey(v => !v)} className="p-2 rounded-lg border border-border hover:bg-muted transition-colors">
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <div className="flex gap-2">
                  <button onClick={removeKey} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10 transition-colors">
                    Remover
                  </button>
                  <button onClick={() => { setKeyInput(""); setWindsorKey(""); clearWindsorKey(); }}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors">
                    Trocar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Insira sua API Key do Windsor.ai</Label>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    value={keyInput}
                    onChange={e => setKeyInput(e.target.value)}
                    placeholder="wai_xxxxxxxxxxxxxxxx"
                    className="h-9 font-mono text-sm rounded-lg"
                    onKeyDown={e => e.key === "Enter" && saveKey()}
                  />
                  <Button size="sm" onClick={saveKey} disabled={!keyInput.trim()} className="h-9 px-4">
                    Salvar
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Encontre em <strong>Windsor.ai → Settings → API Keys</strong>. Acesso read-only, armazenado localmente.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Conectores disponíveis</p>
            <div className="space-y-2">
              {[
                { name: "Instagram Organic", connected: !!windsorKey },
                { name: "Meta Ads", connected: !!windsorKey },
                { name: "Google Ads", connected: false },
              ].map(c => (
                <div key={c.name} className="flex items-center justify-between text-sm py-1.5 border-b border-border last:border-0">
                  <span>{c.name}</span>
                  <span className={`text-[11px] font-semibold ${c.connected ? "text-success" : "text-muted-foreground"}`}>
                    {c.connected ? "✓ Conectado" : "Não conectado"}
                  </span>
                </div>
              ))}
            </div>
            <a href="https://app.windsor.ai" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline mt-1">
              <ExternalLink size={11} /> Gerenciar conectores no Windsor.ai
            </a>
          </div>
        </div>
      </SectionCard>
      </div>
      <MetaPixelSettingsTab />
      <FinoraSettingsTab />
    </div>
  );
}

export default function Settings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const { settings, loading, fetchSettings, getAuthUrl, disconnect, getCalendars, setCalendar, getSyncLogs } = useGoogleCalendar();
  const [pageLoading, setPageLoading] = useState(true);
  const [calendars, setCalendars] = useState<GoogleCalendarItem[]>([]);
  const [selectedCalendar, setSelectedCalendar] = useState<string>("");
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [connectLoading, setConnectLoading] = useState(false);
  const [syncAllLoading, setSyncAllLoading] = useState(false);
  const [logs, setLogs] = useState<Record<string, unknown>[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const { toast } = useToast();

  // Company settings state
  const [cs, setCs] = useState<CompanySettings>(defaultSettings);
  const [csLoading, setCsLoading] = useState(true);
  const [csSaving, setCsSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      setPageLoading(true);
      setCsLoading(true);
      const [s, companyData] = await Promise.all([fetchSettings(), loadCompanySettings()]);
      setCs(companyData);
      setCsLoading(false);
      if (s?.is_connected) {
        loadCalendars();
        loadLogs();
      }
      setPageLoading(false);
    };
    load();
  }, []);

  useEffect(() => {
    const tab = searchParams.get("tab") as SettingsTab | null;
    if (tab && SETTINGS_TABS.some((t) => t.id === tab)) {
      setActiveTab(tab);
    }
  }, []);

  useEffect(() => {
    const googleParam = searchParams.get("google");
    if (googleParam === "connected") {
      toast({ title: "✅ Google Agenda conectado com sucesso!" });
      setSearchParams({});
      fetchSettings().then((s) => {
        if (s?.is_connected) {
          loadCalendars();
          loadLogs();
        }
        setPageLoading(false);
      });
    } else if (googleParam === "error") {
      const reason = searchParams.get("reason") || "unknown";
      toast({ title: "Erro ao conectar Google Agenda", description: `Motivo: ${reason}`, variant: "destructive" });
      setSearchParams({});
    }
  }, [searchParams]);

  const loadCalendars = async () => {
    setCalendarLoading(true);
    try {
      const list = await getCalendars();
      setCalendars(list);
    } catch {} finally {
      setCalendarLoading(false);
    }
  };

  const loadLogs = async () => {
    setLogsLoading(true);
    try {
      const l = await getSyncLogs();
      setLogs(l);
    } finally {
      setLogsLoading(false);
    }
  };

  const handleConnect = async () => {
    setConnectLoading(true);
    try {
      const url = await getAuthUrl();
      window.location.href = url;
    } catch {
      toast({ title: "Erro ao iniciar conexão", variant: "destructive" });
      setConnectLoading(false);
    }
  };

  const handleDisconnect = async () => {
    await disconnect();
    setCalendars([]);
    setLogs([]);
  };

  const handleSaveCalendar = async () => {
    if (!selectedCalendar) return;
    const cal = calendars.find((c) => c.id === selectedCalendar);
    await setCalendar(selectedCalendar, cal?.summary || selectedCalendar);
    await fetchSettings();
  };

  const handleSyncAll = async () => {
    setSyncAllLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Não autenticado");
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/google-calendar-sync`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ action: "sync-all-contracts" }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erro");
      const removed = json.deleted_total
        ? ` · ${json.deleted}/${json.deleted_total} cancelado(s) removido(s)`
        : "";
      const orphanRemoved = json.orphan_total
        ? ` · ${json.orphan_deleted}/${json.orphan_total} órfão(s) removido(s)`
        : "";
      const visits = json.visits_total !== undefined
        ? ` · ${json.visits_synced}/${json.visits_total} visita(s)`
        : "";
      const visitsRemoved = json.visits_deleted_total
        ? ` · ${json.visits_deleted}/${json.visits_deleted_total} visita(s) cancelada(s) removida(s)`
        : "";
      toast({ title: `✅ ${json.synced}/${json.total} contratos${visits}${removed}${orphanRemoved}${visitsRemoved}` });
      loadLogs();
    } catch (e: any) {
      toast({ title: "Erro ao sincronizar", description: e.message, variant: "destructive" });
    } finally {
      setSyncAllLoading(false);
    }
  };

  const handleSaveCompany = async () => {
    setCsSaving(true);
    try {
      await saveCompanySettings(cs);
      toast({ title: "✅ Configurações salvas com sucesso!" });
    } catch (e: any) {
      toast({ title: "Erro ao salvar", description: e.message, variant: "destructive" });
    } finally {
      setCsSaving(false);
    }
  };

  const updateCs = (field: keyof CompanySettings, value: any) => {
    setCs((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="animate-fade-in space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fc-text-900)", letterSpacing: "-0.4px" }}>
          Configurações
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>
          Gerencie integrações e preferências do sistema
        </p>
      </div>

      <div className="space-y-6">
        {/* Tab bar */}
        <TabBar
          tabs={SETTINGS_TABS.map((t) => ({ id: t.id, label: t.label, Icon: t.icon }))}
          active={activeTab}
          onChange={(id) => setActiveTab(id as SettingsTab)}
        />

        {activeTab === "general" && (
          <div className="grid gap-6 lg:grid-cols-2 stagger-fade-in">
            {/* Company Data */}
            <SectionCard icon={Building2} title="Dados da Empresa" description="Informações cadastrais do espaço">
              {csLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs">Nome da empresa</Label>
                      <Input
                        value={cs.company_name}
                        onChange={(e) => updateCs("company_name", e.target.value)}
                        placeholder="Espaço Lamoniê"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">CNPJ</Label>
                      <Input
                        value={cs.cnpj}
                        onChange={(e) => updateCs("cnpj", cnpjMask(e.target.value))}
                        placeholder="00.000.000/0000-00"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Telefone</Label>
                      <Input
                        value={cs.phone}
                        onChange={(e) => updateCs("phone", phoneMask(e.target.value))}
                        placeholder="(00) 00000-0000"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Email</Label>
                      <Input
                        value={cs.email}
                        onChange={(e) => updateCs("email", e.target.value)}
                        placeholder="contato@lamonie.com.br"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Endereço</Label>
                      <Input
                        value={cs.address}
                        onChange={(e) => updateCs("address", e.target.value)}
                        placeholder="Rua, número, bairro, cidade"
                        className="mt-1"
                      />
                    </div>
                  </div>
                  <Button onClick={handleSaveCompany} disabled={csSaving} className="gap-2 w-full sm:w-auto mt-2">
                    {csSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    {csSaving ? "Salvando..." : "Salvar alterações"}
                  </Button>
                </>
              )}
            </SectionCard>

            {/* Financial */}
            <SectionCard icon={CreditCard} title="Financeiro" description="Preferências de pagamento e recibos">
              {csLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs">Banco padrão</Label>
                      <Input
                        value={cs.default_bank}
                        onChange={(e) => updateCs("default_bank", e.target.value)}
                        placeholder="Ex: Banco do Brasil"
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Chave Pix</Label>
                      <Input
                        value={cs.default_pix_key}
                        onChange={(e) => updateCs("default_pix_key", e.target.value)}
                        placeholder="CPF, email ou chave aleatória"
                        className="mt-1"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs">Categoria padrão (entrada)</Label>
                        <Input
                          value={cs.default_entry_category}
                          onChange={(e) => updateCs("default_entry_category", e.target.value)}
                          className="mt-1"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Categoria padrão (saída)</Label>
                        <Input
                          value={cs.default_expense_category}
                          onChange={(e) => updateCs("default_expense_category", e.target.value)}
                          className="mt-1"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-border pt-4 mt-2 space-y-3">
                    <SettingRow label="Gerar recibo automático" description="Ao confirmar pagamento">
                      <Switch
                        checked={cs.auto_receipt}
                        onCheckedChange={(v) => updateCs("auto_receipt", v)}
                      />
                    </SettingRow>
                    <SettingRow label="Confirmar pagamento automático" description="Quando sinal é registrado">
                      <Switch
                        checked={cs.auto_confirm_payment}
                        onCheckedChange={(v) => updateCs("auto_confirm_payment", v)}
                      />
                    </SettingRow>
                  </div>
                  <Button onClick={handleSaveCompany} disabled={csSaving} className="gap-2 w-full sm:w-auto mt-2">
                    {csSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    {csSaving ? "Salvando..." : "Salvar alterações"}
                  </Button>
                </>
              )}
            </SectionCard>

            {/* Google Calendar Integration */}
            <SectionCard icon={Calendar} title="Google Agenda" description="Sincronize eventos automaticamente">
              {pageLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : settings?.is_connected ? (
                <>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-success/8 border border-success/20">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge className="bg-success/15 text-success border-success/30">
                          <CheckCircle2 size={11} className="mr-1" /> Conectado
                        </Badge>
                      </div>
                      {settings.connected_email && (
                        <p className="text-xs text-muted-foreground mt-1">{settings.connected_email}</p>
                      )}
                      {settings.last_check_at && (
                        <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                          Conexão verificada em {new Date(settings.last_check_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleDisconnect}
                      disabled={loading}
                      className="h-8 text-xs text-danger hover:text-danger border-danger/30 hover:bg-danger/5"
                    >
                      Desconectar
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">Calendário padrão</Label>
                    {calendarLoading ? (
                      <Skeleton className="h-10 w-full" />
                    ) : (
                      <div className="flex gap-2">
                        <Select
                          value={selectedCalendar || settings.calendar_id || "primary"}
                          onValueChange={setSelectedCalendar}
                        >
                          <SelectTrigger className="flex-1">
                            <SelectValue placeholder="Selecionar calendário..." />
                          </SelectTrigger>
                          <SelectContent>
                            {calendars.map((cal) => (
                              <SelectItem key={cal.id} value={cal.id}>
                                {cal.summary} {cal.primary && "(principal)"}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          onClick={handleSaveCalendar}
                          disabled={!selectedCalendar}
                          className="h-10"
                        >
                          Salvar
                        </Button>
                      </div>
                    )}
                    {settings.calendar_name && !selectedCalendar && (
                      <p className="text-xs text-muted-foreground">
                        Atual: <span className="font-medium">{settings.calendar_name}</span>
                      </p>
                    )}
                  </div>

                  <div className="border-t border-border pt-4 space-y-3">
                    <SettingRow label="Criar evento ao assinar contrato">
                      <Switch defaultChecked />
                    </SettingRow>
                    <SettingRow label="Atualizar ao pagar sinal">
                      <Switch defaultChecked />
                    </SettingRow>
                    <SettingRow label="Remover ao cancelar contrato">
                      <Switch defaultChecked />
                    </SettingRow>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleSyncAll}
                      disabled={syncAllLoading}
                      className="gap-2 w-full mt-2"
                    >
                      {syncAllLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                      Sincronizar todos os contratos
                    </Button>
                  </div>

                  {/* Sync logs */}
                  <div className="space-y-2 border-t border-border pt-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">Histórico de sincronização</p>
                      <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={loadLogs} disabled={logsLoading}>
                        <RefreshCw size={11} className={logsLoading ? "animate-spin" : ""} /> Atualizar
                      </Button>
                    </div>
                    {logsLoading ? (
                      <Skeleton className="h-24 w-full" />
                    ) : logs.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">Nenhum log ainda.</p>
                    ) : (
                      <div className="rounded-xl border border-border overflow-hidden">
                        <div className="divide-y divide-border max-h-40 overflow-y-auto">
                          {logs.map((log) => (
                            <div key={String(log.id)} className="flex items-start gap-3 px-3 py-2 text-xs">
                              {log.status === "success" ? (
                                <CheckCircle2 size={12} className="text-success mt-0.5 shrink-0" />
                              ) : (
                                <XCircle size={12} className="text-danger mt-0.5 shrink-0" />
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-medium truncate">{String(log.action)}</p>
                                <p className="text-muted-foreground truncate">{String(log.message || "")}</p>
                              </div>
                              <span className="text-muted-foreground/60 shrink-0">
                                {new Date(String(log.created_at)).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  {settings?.disconnected_at && settings.disconnect_reason && settings.disconnect_reason !== "manual" && (
                    <div className="rounded-xl border p-3 text-xs space-y-1" style={{ borderColor: "rgba(217,119,6,0.35)", background: "rgba(245,158,11,0.08)" }}>
                      <p className="font-semibold text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                        <AlertCircle size={13} /> Caiu sozinho em {new Date(settings.disconnected_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                      </p>
                      <p className="text-muted-foreground break-words">Motivo: {settings.disconnect_reason}</p>
                    </div>
                  )}
                  <p className="text-sm text-muted-foreground">
                    Conecte sua conta Google para sincronizar contratos e visitas automaticamente.
                  </p>
                  <div className="rounded-xl bg-muted/40 border border-border p-4 space-y-2">
                    <p className="text-xs font-semibold text-foreground uppercase tracking-wide">O que será sincronizado</p>
                    <ul className="space-y-1.5 text-xs text-muted-foreground">
                      <li className="flex items-center gap-2"><CheckCircle2 size={11} className="text-success" /> Contratos assinados → eventos no Google Agenda</li>
                      <li className="flex items-center gap-2"><CheckCircle2 size={11} className="text-success" /> Mudanças de status → atualização automática</li>
                      <li className="flex items-center gap-2"><CheckCircle2 size={11} className="text-success" /> Eventos do Google → bloqueios visíveis no CRM</li>
                    </ul>
                  </div>
                  <Button onClick={handleConnect} disabled={connectLoading} className="gap-2 w-full sm:w-auto">
                    {connectLoading ? <Loader2 size={15} className="animate-spin" /> : <ExternalLink size={15} />}
                    Conectar com Google Agenda
                  </Button>
                </div>
              )}
            </SectionCard>

            {/* Notifications */}
            <SectionCard icon={Bell} title="Notificações" description="Alertas e avisos do sistema">
              <PushDeviceSettings />
              <div className="space-y-3">
                <SettingRow label="Novo contrato assinado" description="Receber alerta quando um contrato for assinado">
                  <Switch defaultChecked />
                </SettingRow>
                <SettingRow label="Pagamento recebido" description="Notificar ao registrar pagamento">
                  <Switch defaultChecked />
                </SettingRow>
                <SettingRow label="Pagamento pendente" description="Lembrete de pagamentos próximos">
                  <Switch defaultChecked />
                </SettingRow>
                <SettingRow label="Visita agendada" description="Alerta ao agendar nova visita">
                  <Switch defaultChecked />
                </SettingRow>
                <SettingRow label="Cancelamento" description="Notificar cancelamentos de contratos/visitas">
                  <Switch defaultChecked />
                </SettingRow>
              </div>
            </SectionCard>

            {/* Security — full width */}
            <div className="lg:col-span-2">
              <SectionCard icon={Shield} title="Segurança" description="Autenticação e logs do sistema">
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="space-y-3">
                    <div>
                      <Label className="text-xs">Email de login</Label>
                      <Input disabled placeholder="usuario@email.com" className="mt-1 bg-muted/30" />
                    </div>
                    <div>
                      <Label className="text-xs">Alterar senha</Label>
                      <Input type="password" placeholder="Nova senha" className="mt-1" />
                    </div>
                    <Button variant="outline" className="gap-2 w-full sm:w-auto">
                      <Shield size={15} /> Atualizar senha
                    </Button>
                  </div>
                  <div className="space-y-3">
                    <SettingRow label="Encerrar sessões ativas" description="Desconectar todos os dispositivos">
                      <Button variant="outline" size="sm" className="h-8 text-xs">
                        Encerrar
                      </Button>
                    </SettingRow>
                    <SettingRow label="Log jurídico" description="Visualizar assinaturas e auditorias">
                      <Button variant="outline" size="sm" className="h-8 text-xs">
                        Visualizar
                      </Button>
                    </SettingRow>
                  </div>
                </div>
              </SectionCard>
            </div>

            {/* Manutenção — limpeza de armazenamento */}
            <div className="lg:col-span-2">
              <SectionCard icon={HardDrive} title="Manutenção" description="Armazenamento e limpeza do Supabase">
                <StorageCleanupRow />
              </SectionCard>
            </div>
          </div>
        )}

        {activeTab === "portfolio" && <PortfolioAdmin embedded />}
        {activeTab === "catalog" && <CatalogSettingsTab />}
        {activeTab === "contract-rules" && <ContractRulesSettingsTab />}
        {activeTab === "schedule" && <ScheduleSettingsTab />}
        {activeTab === "mercadopago" && <MercadoPagoSettingsTab />}
        {activeTab === "integrations" && <IntegrationsTab />}
        {activeTab === "webhook-sim" && <WebhookSimulatorTab />}
      </div>
    </div>
  );
}

/**
 * Limpeza de armazenamento: remove do bucket `documents` os arquivos que não
 * têm mais nenhuma referência no banco (uploads interrompidos, versões
 * substituídas). Sempre analisa antes de apagar.
 */
function StorageCleanupRow() {
  const { toast } = useToast();
  const [orphans, setOrphans] = useState<number | null>(null);
  const [busy, setBusy] = useState<"scan" | "clean" | null>(null);

  async function run(dryRun: boolean) {
    setBusy(dryRun ? "scan" : "clean");
    const { data, error } = await supabase.functions.invoke("storage-cleanup", { body: { dry_run: dryRun } });
    setBusy(null);

    const payload = data as { orphans?: number; removed?: number; error?: string } | null;
    if (error || payload?.error) {
      toast({
        title: "Não foi possível executar",
        description: payload?.error === "forbidden" ? "Apenas o dono do CRM pode limpar." : "Tente novamente.",
        variant: "destructive",
      });
      return;
    }

    if (dryRun) {
      setOrphans(payload?.orphans ?? 0);
      toast({
        title: payload?.orphans ? `${payload.orphans} arquivo(s) sem uso` : "Nada para limpar",
        description: payload?.orphans ? "Revise e confirme a remoção." : "Seu armazenamento já está limpo.",
      });
    } else {
      setOrphans(0);
      toast({ title: `${payload?.removed ?? 0} arquivo(s) removido(s)`, description: "Espaço liberado no Supabase." });
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Procura arquivos no armazenamento que não estão mais ligados a nenhum contrato, orçamento ou documento —
        sobras de uploads interrompidos e versões antigas. Contratos e documentos em uso nunca são tocados.
      </p>

      {orphans !== null && (
        <div className="rounded-xl border px-4 py-3 text-sm" style={{ background: orphans ? "#FFF6ED" : "#ECFDF3" }}>
          {orphans
            ? <>Encontrados <span className="font-semibold">{orphans}</span> arquivo(s) sem uso, prontos para remoção.</>
            : <>Nenhum arquivo sem uso. Armazenamento otimizado.</>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="gap-2" disabled={busy !== null} onClick={() => run(true)}>
          {busy === "scan" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
          Analisar armazenamento
        </Button>
        <Button
          variant="outline"
          className="gap-2 text-red-600"
          disabled={busy !== null || !orphans}
          onClick={() => {
            if (confirm(`Remover ${orphans} arquivo(s) sem uso? Esta ação não pode ser desfeita.`)) run(false);
          }}
        >
          {busy === "clean" ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
          Remover sem uso
        </Button>
      </div>
    </div>
  );
}
