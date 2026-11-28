import { useState } from "react";
import { Bell, BellOff, Loader2, Send, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useNotificationPermission, type PushStatus } from "@/hooks/usePushSubscription";

const STATUS_INFO: Record<PushStatus, { label: string; tone: "ok" | "warn" | "off"; hint: string }> = {
  checking:        { label: "Verificando…", tone: "off",  hint: "Conferindo a inscrição deste aparelho." },
  on:              { label: "Ativas",       tone: "ok",   hint: "Este aparelho recebe alertas mesmo com o app fechado." },
  off:             { label: "Desativadas",  tone: "warn", hint: "Toque em Ativar para receber alertas neste aparelho." },
  denied:          { label: "Bloqueadas",   tone: "warn", hint: "Libere em Ajustes do iPhone → Notificações → Lamoniê (ou nas permissões do navegador) e volte aqui." },
  "needs-install": { label: "Instale o app", tone: "warn", hint: "No iPhone, as notificações só funcionam no app da Tela de Início: no Safari, toque em Compartilhar → Adicionar à Tela de Início e abra por lá." },
  unsupported:     { label: "Sem suporte",  tone: "off",  hint: "Este navegador não recebe notificações. No iPhone, use o app instalado na Tela de Início (iOS 16.4 ou mais novo)." },
};

export default function PushDeviceSettings() {
  const { status, subscribeToPush, sendTest } = useNotificationPermission();
  const [busy, setBusy] = useState<"activate" | "test" | null>(null);
  const info = STATUS_INFO[status];

  const activate = async () => {
    setBusy("activate");
    // Já ativo → "Reativar" refaz a inscrição do zero.
    const ok = await subscribeToPush(status === "on");
    setBusy(null);
    if (ok) toast.success("Notificações ativadas neste aparelho");
    else toast.error("Não foi possível ativar", { description: STATUS_INFO.denied.hint });
  };

  const test = async () => {
    setBusy("test");
    const r = await sendTest();
    setBusy(null);
    if (r.ok) toast.success("Teste enviado", { description: r.message });
    else toast.error("Teste não entregue", { description: r.message });
  };

  const canActivate = status === "off" || status === "on";

  return (
    <div className="rounded-xl border border-border p-3 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Smartphone size={16} className="mt-0.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="text-sm font-medium">Este aparelho</p>
            <p className="text-xs text-muted-foreground mt-0.5">{info.hint}</p>
          </div>
        </div>
        <Badge
          variant="outline"
          className={
            info.tone === "ok" ? "border-success/40 text-success shrink-0"
            : info.tone === "warn" ? "border-amber-500/40 text-amber-600 shrink-0"
            : "shrink-0"
          }
        >
          {status === "on" ? <Bell size={12} className="mr-1" /> : <BellOff size={12} className="mr-1" />}
          {info.label}
        </Badge>
      </div>

      {canActivate && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={status === "on" ? "outline" : "default"} onClick={activate} disabled={busy !== null}>
            {busy === "activate" ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Bell size={14} className="mr-1.5" />}
            {status === "on" ? "Reativar" : "Ativar"}
          </Button>
          {status === "on" && (
            <Button size="sm" variant="outline" onClick={test} disabled={busy !== null}>
              {busy === "test" ? <Loader2 size={14} className="mr-1.5 animate-spin" /> : <Send size={14} className="mr-1.5" />}
              Enviar teste
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
