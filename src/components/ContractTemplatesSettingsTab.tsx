import { useEffect, useRef, useState } from "react";
import { Upload, FileText, Loader2, CheckCircle2, Trash2, Save, Sparkles, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ALL_PLACEHOLDERS, type TemplateKind } from "@/lib/contractTemplate";
import { getAuthUser } from "@/lib/authUser";

type Template = {
  id: string;
  kind: TemplateKind;
  template_text: string;
  source_pdf_name: string | null;
  placeholders: string[];
  updated_at: string;
};

const KIND_LABEL: Record<TemplateKind, string> = {
  normal: "Contrato Normal",
  day_use: "Contrato Day Use",
};

const KIND_DESC: Record<TemplateKind, string> = {
  normal: "Modelo aplicado em contratos da aba Contratos.",
  day_use: "Modelo aplicado em contratos da aba Day Use.",
};

export default function ContractTemplatesSettingsTab() {
  const [templates, setTemplates] = useState<Record<TemplateKind, Template | null>>({
    normal: null,
    day_use: null,
  });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from("contract_templates").select("*");
    const map: Record<TemplateKind, Template | null> = { normal: null, day_use: null };
    (data || []).forEach((row: any) => {
      map[row.kind as TemplateKind] = row as Template;
    });
    setTemplates(map);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-md border border-border/60 bg-muted/10 p-4">
        <div className="flex items-start gap-3">
          <Sparkles className="text-primary shrink-0 mt-0.5" size={18} />
          <div className="space-y-1">
            <p className="text-sm font-medium">Modelos de contrato com IA</p>
            <p className="text-xs text-muted-foreground">
              Importe um PDF do seu modelo de contrato. A IA lê o documento e cria um template
              reutilizável — ao gerar um contrato para um cliente, os campos pessoais (nome, CPF,
              data, valores etc.) são preenchidos automaticamente.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <TemplateCard kind="normal" template={templates.normal} onChanged={load} />
        <TemplateCard kind="day_use" template={templates.day_use} onChanged={load} />
      </div>

      <PlaceholdersReference />
    </div>
  );
}

function TemplateCard({
  kind, template, onChanged,
}: { kind: TemplateKind; template: Template | null; onChanged: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState(template?.template_text || "");
  const [showEditor, setShowEditor] = useState(false);

  useEffect(() => { setText(template?.template_text || ""); }, [template]);

  const handleFile = async (file: File) => {
    if (file.type !== "application/pdf") {
      toast.error("Selecione um arquivo PDF");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Arquivo muito grande (máx 10MB)");
      return;
    }
    setImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const base64 = btoa(binary);

      const { data, error } = await supabase.functions.invoke("parse-contract-template", {
        body: { pdfBase64: base64 },
      });
      if (error) throw new Error(error.message);
      if (!data?.success) throw new Error(data?.error || "Falha ao processar PDF");

      const { data: { user } } = await getAuthUser();
      if (!user) throw new Error("Não autenticado");

      const payload = {
        user_id: user.id,
        kind,
        template_text: data.templateText as string,
        placeholders: data.placeholders || [],
        source_pdf_name: file.name,
      };
      const { error: upErr } = await supabase
        .from("contract_templates")
        .upsert(payload, { onConflict: "user_id,kind" });
      if (upErr) throw upErr;

      toast.success("Modelo importado com sucesso!");
      onChanged();
      setShowEditor(true);
    } catch (e: any) {
      toast.error(e.message || "Erro ao importar modelo");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async () => {
    if (!template) return;
    setSaving(true);
    try {
      const found = ALL_PLACEHOLDERS.filter((p) => text.includes(`{{${p}}}`));
      const { error } = await supabase
        .from("contract_templates")
        .update({ template_text: text, placeholders: found })
        .eq("id", template.id);
      if (error) throw error;
      toast.success("Modelo salvo");
      onChanged();
    } catch (e: any) {
      toast.error(e.message || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!template) return;
    if (!confirm(`Excluir o modelo de ${KIND_LABEL[kind]}?`)) return;
    const { error } = await supabase.from("contract_templates").delete().eq("id", template.id);
    if (error) { toast.error("Erro ao excluir"); return; }
    toast.success("Modelo excluído");
    setShowEditor(false);
    onChanged();
  };

  const placeholdersFound = (template?.placeholders as string[] | undefined) || [];

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="font-display font-semibold text-base">{KIND_LABEL[kind]}</h3>
          <p className="text-xs text-muted-foreground">{KIND_DESC[kind]}</p>
        </div>
        {template ? (
          <Badge variant="default" className="gap-1 shrink-0">
            <CheckCircle2 size={12} /> Configurado
          </Badge>
        ) : (
          <Badge variant="outline" className="shrink-0">Não configurado</Badge>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".pdf"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
      />

      {!template ? (
        <div
          onClick={() => !importing && fileRef.current?.click()}
          className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border hover:border-primary/50 p-8 cursor-pointer transition-colors"
        >
          {importing ? (
            <>
              <Loader2 size={28} className="animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Analisando PDF com IA...</p>
            </>
          ) : (
            <>
              <Upload size={26} className="text-muted-foreground" />
              <p className="text-sm font-medium">Importar PDF do modelo</p>
              <p className="text-xs text-muted-foreground">Máximo 10MB</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FileText size={12} />
            <span className="truncate">{template.source_pdf_name || "Modelo personalizado"}</span>
          </div>

          {placeholdersFound.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {placeholdersFound.map((p) => (
                <span key={p} className="text-[10px] font-mono bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                  {`{{${p}}}`}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowEditor((s) => !s)} className="gap-1.5">
              <Eye size={13} /> {showEditor ? "Ocultar" : "Visualizar / editar"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={importing} className="gap-1.5">
              {importing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              Substituir PDF
            </Button>
            <Button size="sm" variant="outline" onClick={handleDelete} className="gap-1.5 text-danger">
              <Trash2 size={13} /> Excluir
            </Button>
          </div>

          {showEditor && (
            <div className="space-y-2 pt-2">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={14}
                className="font-mono text-xs"
              />
              <div className="flex justify-end">
                <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5">
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  Salvar alterações
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function PlaceholdersReference() {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
        Placeholders disponíveis
      </p>
      <p className="text-xs text-muted-foreground mb-3">
        Estas variáveis são substituídas automaticamente pelos dados do cliente/evento ao gerar
        cada contrato. Use-as ao editar o modelo manualmente.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {ALL_PLACEHOLDERS.map((p) => (
          <code key={p} className="text-[11px] bg-muted px-1.5 py-0.5 rounded">{`{{${p}}}`}</code>
        ))}
      </div>
    </Card>
  );
}
