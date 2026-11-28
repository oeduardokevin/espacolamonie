import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useGoogleCalendar } from "@/hooks/useGoogleCalendar";
import { addNotification } from "@/hooks/useNotifications";
import { Button } from "@/components/ui/button";
import { getAuthUser } from "@/lib/authUser";

interface ConnectionState {
  is_connected: boolean;
  connected_at: string | null;
  disconnected_at: string | null;
  disconnect_reason: string | null;
}

const RECHECK_MS = 5 * 60 * 1000;

function fmtWhen(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * Faixa no topo do CRM quando o Google Agenda caiu sozinho (não quando foi
 * desconectado de propósito). Some assim que reconecta.
 */
export default function GoogleDisconnectedBanner() {
  const [state, setState] = useState<ConnectionState | null>(null);
  const [connecting, setConnecting] = useState(false);
  const { getAuthUrl } = useGoogleCalendar();

  useEffect(() => {
    let alive = true;

    const load = async () => {
      const { data: { user } } = await getAuthUser();
      if (!user) return;
      // Colunas novas ainda não estão nos tipos gerados do Supabase.
      const { data } = await (supabase.from("google_settings") as any)
        .select("is_connected, connected_at, disconnected_at, disconnect_reason")
        .eq("user_id", user.id)
        .maybeSingle();
      if (alive) setState((data as ConnectionState) ?? null);
    };

    load();
    const timer = window.setInterval(load, RECHECK_MS);
    const onFocus = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const dropped =
    !!state &&
    !state.is_connected &&
    !!state.disconnected_at &&
    state.disconnect_reason !== "manual";

  // Também deixa registrado no sino de notificações do CRM.
  useEffect(() => {
    if (!dropped || !state) return;
    addNotification({
      title: "Google Agenda desconectado",
      body: `Desde ${fmtWhen(state.disconnected_at)}. Os eventos não estão indo para a agenda.`,
      tag: `google-disconnected-${state.disconnected_at}`,
      url: "/admin/settings?tab=general",
      icon: "⚠️",
    });
  }, [dropped, state]);

  if (!dropped || !state) return null;

  const reconnect = async () => {
    setConnecting(true);
    try {
      window.location.href = await getAuthUrl();
    } catch {
      setConnecting(false);
    }
  };

  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center"
      style={{ borderColor: "rgba(217,119,6,0.35)", background: "rgba(245,158,11,0.08)" }}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-amber-800 dark:text-amber-400">
            Google Agenda desconectado desde {fmtWhen(state.disconnected_at)}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Contratos e visitas novos não estão indo para a agenda. Reconecte para voltar a sincronizar.
          </p>
        </div>
      </div>
      <Button size="sm" onClick={reconnect} disabled={connecting} className="shrink-0 gap-1.5">
        {connecting ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
        Reconectar
      </Button>
    </div>
  );
}
