import { useEffect, useState } from "react";
import { Plus, RotateCcw, Save, Trash2, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_CONTRACT_RULES, normalizeContractRules, type ContractRule, type ContractRuleIconKey } from "@/lib/contractRules";
import { getAuthUser } from "@/lib/authUser";

const ICON_OPTIONS: { value: ContractRuleIconKey; label: string }[] = [
  { value: "users", label: "Pessoas" },
  { value: "clock", label: "Horário" },
  { value: "sparkles", label: "Limpeza" },
  { value: "volume", label: "Som" },
  { value: "car", label: "Estacionamento" },
  { value: "paw", label: "Animais" },
  { value: "cigarette", label: "Fumantes" },
  { value: "palette", label: "Decoração" },
  { value: "calendar", label: "Troca de data" },
];

export default function ContractRulesSettingsTab() {
  const [rules, setRules] = useState<ContractRule[]>(DEFAULT_CONTRACT_RULES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadRules();
  }, []);

  const loadRules = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("contract_templates")
        .select("placeholders")
        .eq("user_id", user.id)
        .eq("kind", "contract_rules")
        .maybeSingle();

      if (error && error.code !== "PGRST116") throw error;
      setRules(normalizeContractRules((data?.placeholders as any)?.rules));
    } catch {
      setRules(DEFAULT_CONTRACT_RULES);
    } finally {
      setLoading(false);
    }
  };

  const saveRules = async () => {
    setSaving(true);
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) throw new Error("Não autenticado");

      const cleanedRules = normalizeContractRules(rules);
      const { data: existing } = await supabase
        .from("contract_templates")
        .select("id")
        .eq("user_id", user.id)
        .eq("kind", "contract_rules")
        .maybeSingle();

      const payload = {
        user_id: user.id,
        kind: "contract_rules",
        template_text: "Regras da tela de assinatura",
        placeholders: { rules: cleanedRules },
        updated_at: new Date().toISOString(),
      };

      const { error } = existing
        ? await supabase
          .from("contract_templates")
          .update(payload)
          .eq("id", existing.id)
        : await supabase
          .from("contract_templates")
        .upsert({
          ...payload,
          created_at: new Date().toISOString(),
        });

      if (error) throw error;
      setRules(cleanedRules);
      toast({ title: "✅ Regras do contrato salvas!" });
    } catch (e: any) {
      toast({ title: "Erro ao salvar regras", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const updateRule = (index: number, patch: Partial<ContractRule>) => {
    setRules((prev) => prev.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  };

  const addRule = () => {
    setRules((prev) => [...prev, {
      icon: "users",
      title: "Nova regra",
      description: "Descreva aqui a regra que o cliente deve aceitar.",
      active: true,
    }]);
  };

  const removeRule = (index: number) => {
    setRules((prev) => prev.filter((_, i) => i !== index));
  };

  const moveRule = (index: number, direction: -1 | 1) => {
    setRules((prev) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      return next;
    });
  };

  const restoreDefaults = () => {
    setRules(DEFAULT_CONTRACT_RULES);
  };

  return (
    <div className="space-y-6 stagger-fade-in">
      <Card className="card-premium">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-display">Regras da assinatura do contrato</CardTitle>
              <CardDescription className="text-xs mt-1">
                Edite as regras que aparecem para o cliente antes da assinatura.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={restoreDefaults} className="gap-2">
                <RotateCcw size={14} /> Restaurar padrão
              </Button>
              <Button size="sm" onClick={saveRules} disabled={saving || loading} className="gap-2">
                <Save size={14} /> {saving ? "Salvando..." : "Salvar regras"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm text-muted-foreground">
            As regras ativas serão exibidas na tela de assinatura. O cliente precisa marcar todas para continuar.
          </div>

          {loading ? (
            <div className="rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">
              Carregando regras...
            </div>
          ) : (
            <div className="space-y-4">
              {rules.map((rule, index) => (
                <div key={`${rule.title}-${index}`} className="rounded-2xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <GripVertical size={16} className="text-muted-foreground" />
                      <p className="text-sm font-semibold">Regra {index + 1}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => moveRule(index, -1)} disabled={index === 0}>
                        Subir
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => moveRule(index, 1)} disabled={index === rules.length - 1}>
                        Descer
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => removeRule(index)} className="text-destructive hover:text-destructive">
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-[160px_1fr]">
                    <div className="space-y-2">
                      <Label className="text-xs">Ícone</Label>
                      <Select value={rule.icon} onValueChange={(value) => updateRule(index, { icon: value as ContractRuleIconKey })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ICON_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2">
                        <span className="text-xs text-muted-foreground">Ativa</span>
                        <Switch checked={rule.active} onCheckedChange={(active) => updateRule(index, { active })} />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs">Título</Label>
                        <Input
                          value={rule.title}
                          onChange={(e) => updateRule(index, { title: e.target.value })}
                          className="mt-1"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Descrição</Label>
                        <Textarea
                          value={rule.description}
                          onChange={(e) => updateRule(index, { description: e.target.value })}
                          className="mt-1 min-h-[90px]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <Button variant="outline" onClick={addRule} className="w-full gap-2 rounded-xl">
                <Plus size={15} /> Adicionar nova regra
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
