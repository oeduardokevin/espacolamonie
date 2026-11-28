import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Save, Plus, Trash2, RefreshCw, KeyRound, Copy, Wallet } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { EVENT_TYPES } from "@/lib/venueInfo";
import { getAuthUser } from "@/lib/authUser";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ANY = "__qualquer__";

interface Employee {
  id: string;
  name: string;
  paymentValue: number;
  paymentType: string;
  email: string | null;
  finoraEnabled: boolean;
}

interface CommissionRule {
  id: string;
  employeeId: string;
  eventType: string | null;
  year: number | null;
  amount: number;
  excluded: boolean;
}

function generateSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return "finora_cb_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Mesma cascata de public.resolve_commission_value — só para a linha de exemplo.
function resolvePreview(rules: CommissionRule[], employeeId: string, eventType: string, year: number, fallback: number): { amount: number | null; source: string } {
  const forEmp = rules.filter((r) => r.employeeId === employeeId);
  const candidates = [
    forEmp.find((r) => r.eventType === eventType && r.year === year),
    forEmp.find((r) => r.eventType === eventType && r.year === null),
    forEmp.find((r) => r.eventType === null && r.year === year),
    forEmp.find((r) => r.eventType === null && r.year === null),
  ];
  const hit = candidates.find(Boolean);
  if (hit) {
    if (hit.excluded) return { amount: null, source: "regra específica (não paga comissão)" };
    return { amount: hit.amount, source: "regra cadastrada" };
  }
  return { amount: fallback, source: "valor padrão do funcionário (sem regra específica)" };
}

export default function FinoraSettingsTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { toast } = useToast();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [rules, setRules] = useState<CommissionRule[]>([]);

  const [finoraUrl, setFinoraUrl] = useState("https://finoraone.vercel.app/api/integracoes/crm");
  const [finoraKeyInput, setFinoraKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [hasSecret, setHasSecret] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const callbackUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/finora-commission`;

  const [previewEventType, setPreviewEventType] = useState<string>(EVENT_TYPES[3] || "Casamento");
  const [previewYear, setPreviewYear] = useState<number>(new Date().getFullYear());

  const load = async () => {
    setLoading(true);
    const { data: { user } } = await getAuthUser();
    if (!user) { setLoading(false); return; }

    const [{ data: empData }, { data: ruleData }, { data: settingsData }] = await Promise.all([
      (supabase.from("employees" as any) as any).select("*").eq("user_id", user.id),
      (supabase.from("commission_rules" as any) as any).select("*").eq("user_id", user.id),
      (supabase.from("integration_settings_public" as any) as any).select("*").eq("user_id", user.id).maybeSingle(),
    ]);

    setEmployees((empData || []).map((e: any) => ({
      id: e.id, name: e.name, paymentValue: Number(e.payment_value), paymentType: e.payment_type,
      email: e.email, finoraEnabled: e.finora_enabled,
    })));
    setRules((ruleData || []).map((r: any) => ({
      id: r.id, employeeId: r.employee_id, eventType: r.event_type, year: r.year,
      amount: Number(r.amount), excluded: r.excluded,
    })));
    if (settingsData) {
      setFinoraUrl((settingsData as any).finora_url || finoraUrl);
      setHasKey(!!(settingsData as any).has_key);
      setHasSecret(!!(settingsData as any).has_secret);
      setEnabled(!!(settingsData as any).enabled);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const saveFinoraSettings = async (extra: Partial<{ finora_key: string; callback_secret: string }> = {}) => {
    setSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) throw new Error("Não autenticado");

      const payload: Record<string, any> = {
        user_id: user.id, finora_url: finoraUrl.trim(), enabled, updated_at: new Date().toISOString(), ...extra,
      };
      const { error } = await (supabase.from("integration_settings" as any) as any)
        .upsert(payload, { onConflict: "user_id" });
      if (error) throw error;

      toast({ title: "Configurações do Finora salvas" });
      setFinoraKeyInput("");
      await load();
    } catch (e: any) {
      toast({ title: "Erro ao salvar", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateSecret = async () => {
    const secret = generateSecret();
    setNewSecret(secret);
    await saveFinoraSettings({ callback_secret: secret });
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke("finora-sync", { body: {} });
      if (error) throw error;
      toast({ title: "Sincronização concluída", description: `${(data as any)?.synced ?? 0} comissão(ões) enviada(s).` });
    } catch (e: any) {
      toast({ title: "Erro ao sincronizar", description: e.message, variant: "destructive" });
    } finally {
      setSyncing(false);
    }
  };

  const toggleEmployeeFinora = async (emp: Employee, value: boolean) => {
    await (supabase.from("employees" as any) as any).update({ finora_enabled: value }).eq("id", emp.id);
    await load();
  };

  const updateEmployeeEmail = async (emp: Employee, email: string) => {
    await (supabase.from("employees" as any) as any).update({ email }).eq("id", emp.id);
  };

  const addRule = async (employeeId: string) => {
    const { data: { user } } = await getAuthUser();
    if (!user) return;
    await (supabase.from("commission_rules" as any) as any).insert({
      user_id: user.id, employee_id: employeeId, event_type: null, year: null, amount: 100, excluded: false,
    });
    await load();
  };

  const updateRule = async (rule: CommissionRule, patch: Partial<{ eventType: string | null; year: number | null; amount: number; excluded: boolean }>) => {
    const dbPatch: Record<string, any> = {};
    if ("eventType" in patch) dbPatch.event_type = patch.eventType;
    if ("year" in patch) dbPatch.year = patch.year;
    if ("amount" in patch) dbPatch.amount = patch.amount;
    if ("excluded" in patch) dbPatch.excluded = patch.excluded;
    dbPatch.updated_at = new Date().toISOString();
    await (supabase.from("commission_rules" as any) as any).update(dbPatch).eq("id", rule.id);
    await load();
  };

  const deleteRule = async (id: string) => {
    await (supabase.from("commission_rules" as any) as any).delete().eq("id", id);
    await load();
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado!" });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── Regras de comissão ── */}
      <Card className="card-premium">
        <CardHeader className="pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10">
              <Wallet size={20} className="text-emerald-600" />
            </div>
            <div>
              <CardTitle className="text-base font-display">Regras de comissão</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Quanto cada funcionário recebe por contrato, por tipo de evento e ano. A primeira regra que casar vence; day use nunca gera comissão.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {employees.filter((e) => e.paymentType === "por_contrato").map((emp) => {
            const empRules = rules.filter((r) => r.employeeId === emp.id);
            const preview = resolvePreview(rules, emp.id, previewEventType, previewYear, emp.paymentValue);
            return (
              <div key={emp.id} className="rounded-xl border border-border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{emp.name}</p>
                  <span className="text-xs text-muted-foreground">padrão: {fmt(emp.paymentValue)}</span>
                </div>

                <div className="space-y-2">
                  {empRules.length === 0 && (
                    <p className="text-xs text-muted-foreground">Nenhuma regra específica — usa o valor padrão sempre.</p>
                  )}
                  {empRules.map((rule) => (
                    <div key={rule.id} className="flex flex-wrap items-center gap-2 text-xs bg-muted/40 rounded-lg p-2">
                      <Select value={rule.eventType ?? ANY} onValueChange={(v) => updateRule(rule, { eventType: v === ANY ? null : v })}>
                        <SelectTrigger className="h-8 w-[190px] text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={ANY}>Qualquer tipo de evento</SelectItem>
                          {EVENT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Input
                        className="h-8 w-[90px] text-xs"
                        placeholder="Qualquer ano"
                        type="number"
                        value={rule.year ?? ""}
                        onChange={(e) => updateRule(rule, { year: e.target.value ? Number(e.target.value) : null })}
                      />
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground">R$</span>
                        <Input
                          className="h-8 w-[90px] text-xs"
                          type="number"
                          step="0.01"
                          value={rule.amount}
                          disabled={rule.excluded}
                          onChange={(e) => updateRule(rule, { amount: Number(e.target.value) })}
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Switch checked={rule.excluded} onCheckedChange={(v) => updateRule(rule, { excluded: v })} />
                        <span className="text-muted-foreground">não paga comissão</span>
                      </div>
                      <button onClick={() => deleteRule(rule.id)} className="ml-auto text-destructive hover:opacity-70">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => addRule(emp.id)}>
                    <Plus size={12} /> Nova regra
                  </Button>
                </div>

                <div className="border-t border-border pt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Exemplo — se fechar hoje um contrato de</span>
                  <Select value={previewEventType} onValueChange={setPreviewEventType}>
                    <SelectTrigger className="h-7 w-[170px] text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>{EVENT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                  <span className="text-muted-foreground">para o evento em</span>
                  <Input className="h-7 w-[80px] text-xs" type="number" value={previewYear} onChange={(e) => setPreviewYear(Number(e.target.value))} />
                  <span className="text-muted-foreground">→</span>
                  <Badge variant="secondary" className="font-bold">
                    {preview.amount === null ? "não gera comissão" : fmt(preview.amount) + " por unidade"}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">({preview.source})</span>
                </div>
              </div>
            );
          })}
          {employees.filter((e) => e.paymentType === "por_contrato").length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum funcionário com pagamento "por contrato" cadastrado.</p>
          )}
        </CardContent>
      </Card>

      {/* ── Finora ── */}
      <Card className="card-premium">
        <CardHeader className="pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10">
              <KeyRound size={20} className="text-indigo-600" />
            </div>
            <div className="flex-1">
              <CardTitle className="text-base font-display">Finora</CardTitle>
              <CardDescription className="text-xs mt-0.5">Envia comissões previstas/confirmadas automaticamente e recebe de volta quando você marcar como recebido lá.</CardDescription>
            </div>
            <Badge variant={enabled ? "default" : "secondary"} className={enabled ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30" : ""}>
              {enabled ? "Ativo" : "Inativo"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between p-3 rounded-xl bg-secondary border">
            <div>
              <p className="text-sm font-medium">Ativar integração</p>
              <p className="text-xs text-muted-foreground">Habilita o envio automático de comissões ao Finora</p>
            </div>
            <Switch checked={enabled} onCheckedChange={(v) => setEnabled(v)} />
          </div>

          <div>
            <Label className="text-xs">URL do Finora</Label>
            <Input value={finoraUrl} onChange={(e) => setFinoraUrl(e.target.value)} className="mt-1 font-mono text-xs" />
          </div>

          <div>
            <Label className="text-xs">Chave do Finora</Label>
            <div className="flex items-center gap-2 mt-1">
              {hasKey && !finoraKeyInput ? (
                <code className="flex-1 text-xs font-mono bg-muted rounded-lg px-3 py-2 truncate">fin_••••••••••••••••••••••</code>
              ) : (
                <Input
                  type="password"
                  value={finoraKeyInput}
                  onChange={(e) => setFinoraKeyInput(e.target.value)}
                  placeholder="Cole aqui a chave gerada no Finora..."
                  className="font-mono text-xs"
                />
              )}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Gravada só no banco — nunca aparece de novo aqui nem no bundle do site.</p>
          </div>

          <div className="border-t border-border pt-4 space-y-3">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Callback (o Finora chama o CRM)</p>
            <div>
              <Label className="text-xs">Endereço do callback</Label>
              <div className="flex items-center gap-2 mt-1">
                <code className="flex-1 text-xs font-mono bg-muted rounded-lg px-3 py-2 truncate">{callbackUrl}</code>
                <Button size="sm" variant="outline" className="h-9 px-3" onClick={() => copy(callbackUrl)}><Copy size={13} /></Button>
              </div>
            </div>
            <div>
              <Label className="text-xs">Segredo de callback</Label>
              <div className="flex items-center gap-2 mt-1">
                {newSecret ? (
                  <>
                    <code className="flex-1 text-xs font-mono bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2 truncate">{newSecret}</code>
                    <Button size="sm" variant="outline" className="h-9 px-3" onClick={() => copy(newSecret)}><Copy size={13} /></Button>
                  </>
                ) : (
                  <code className="flex-1 text-xs font-mono bg-muted rounded-lg px-3 py-2 truncate">
                    {hasSecret ? "Já configurado — •••••••••••••••••••• (gere um novo para ver)" : "Nenhum segredo gerado ainda"}
                  </code>
                )}
                <Button size="sm" variant="outline" className="h-9 px-3 gap-1.5" onClick={handleGenerateSecret} disabled={saving}>
                  <RefreshCw size={13} /> Gerar novo
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                Cole esse segredo no Finora (como header <code>Authorization: Bearer …</code>) e o endereço do callback acima. Gerar um novo invalida o anterior.
              </p>
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">Funcionários enviados ao Finora</p>
            {employees.map((emp) => (
              <div key={emp.id} className="flex items-center gap-3 text-sm py-1.5 border-b border-border last:border-0">
                <Switch checked={emp.finoraEnabled} onCheckedChange={(v) => toggleEmployeeFinora(emp, v)} />
                <span className="min-w-[120px]">{emp.name}</span>
                <Input
                  defaultValue={emp.email ?? ""}
                  placeholder="email@exemplo.com"
                  className="h-8 text-xs flex-1"
                  onBlur={(e) => updateEmployeeEmail(emp, e.target.value)}
                />
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button onClick={handleSync} variant="outline" disabled={syncing || !enabled} className="gap-2">
              {syncing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Sincronizar agora
            </Button>
            <Button onClick={() => saveFinoraSettings(finoraKeyInput ? { finora_key: finoraKeyInput } : {})} disabled={saving} className="gap-2">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {saving ? "Salvando..." : "Salvar configurações"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
