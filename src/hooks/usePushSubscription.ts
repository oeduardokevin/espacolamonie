import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/authUser";

/**
 * Notificações push (Web Push) do CRM — inclusive no app instalado no iPhone.
 *
 * Por que este arquivo existe: na migração do Lovable para o Supabase próprio,
 * as inscrições (push_subscriptions) foram copiadas, mas as chaves VAPID
 * (push_config) não — o servidor gerou chaves novas. Toda inscrição feita com a
 * chave antiga passou a ser recusada pela Apple/Google (403), e o app achava
 * que estava tudo certo porque o navegador ainda tinha a inscrição antiga.
 *
 * Agora, a cada abertura do CRM:
 *  1. compara a chave da inscrição do aparelho com a chave atual do servidor;
 *  2. se for diferente (ou não existir), refaz a inscrição;
 *  3. registra a inscrição no banco de novo (upsert) — se ela tiver sido
 *     apagada por erro de entrega, volta sozinha.
 */

export type PushStatus =
  | "checking"
  | "unsupported"     // navegador sem suporte (ex.: Safari aberto fora do app instalado)
  | "needs-install"   // iPhone no Safari: precisa "Adicionar à Tela de Início"
  | "denied"          // usuário bloqueou nas permissões
  | "off"             // suportado, mas ainda não ativado neste aparelho
  | "on";             // inscrição válida e registrada no servidor

function isIOS(): boolean {
  try {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  } catch { return false; }
}

function isStandalone(): boolean {
  try {
    return ("standalone" in navigator && (navigator as any).standalone === true) ||
      window.matchMedia("(display-mode: standalone)").matches;
  } catch { return false; }
}

function pushSupported(): boolean {
  return typeof window !== "undefined" &&
    "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(sub: PushSubscription, serverKey: Uint8Array): boolean {
  const k = sub.options?.applicationServerKey;
  if (!k) return true; // navegador não informa a chave: não dá para comparar
  const a = new Uint8Array(k);
  if (a.length !== serverKey.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== serverKey[i]) return false;
  return true;
}

async function getServerKey(): Promise<Uint8Array> {
  const { data, error } = await supabase.functions.invoke("manage-push", {
    body: { action: "get-vapid-key" },
  });
  if (error || !data?.publicKey) throw new Error("Não foi possível obter a chave de notificação do servidor");
  return urlBase64ToUint8Array(data.publicKey);
}

async function saveSubscription(sub: PushSubscription): Promise<void> {
  const { error } = await supabase.functions.invoke("manage-push", {
    body: { action: "subscribe", subscription: sub.toJSON() },
  });
  if (error) throw new Error("Não foi possível registrar este aparelho no servidor");
}

/**
 * Garante uma inscrição válida (chave atual) e registrada no banco.
 * `allowCreate`: cria uma nova se não houver — exige permissão já concedida.
 * `force`: descarta a inscrição atual e cria outra (botão "Reativar"), para o
 * caso de o navegador não informar a chave e a comparação não ser possível.
 */
async function ensureSubscription(allowCreate: boolean, force = false): Promise<boolean> {
  const reg = await navigator.serviceWorker.ready;
  const serverKey = await getServerKey();
  let sub = await reg.pushManager.getSubscription();

  if (sub && (force || !sameKey(sub, serverKey))) {
    console.info("[Push] Inscrição com chave antiga — refazendo.");
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    if (!allowCreate) return false;
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: serverKey as BufferSource,
    });
  }
  await saveSubscription(sub);
  return true;
}

function initialStatus(): PushStatus {
  if (!pushSupported()) return isIOS() && !isStandalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "default") return "off";
  return "checking";
}

// A verificação automática roda uma vez por carregamento do app, mesmo que o
// hook esteja montado em mais de um lugar (aviso flutuante + Configurações).
let autoSync: Promise<PushStatus> | null = null;

function runAutoSync(): Promise<PushStatus> {
  if (!autoSync) {
    autoSync = (async () => {
      const s = initialStatus();
      if (s !== "checking") return s;
      try {
        return (await ensureSubscription(true)) ? "on" : "off";
      } catch (err) {
        console.warn("[Push] Sincronização automática falhou:", err);
        return "off";
      }
    })();
  }
  return autoSync;
}

export interface PushTestResult {
  ok: boolean;
  message: string;
}

export function useNotificationPermission() {
  const [status, setStatus] = useState<PushStatus>(initialStatus);
  const [permission, setPermission] = useState<NotificationPermission>(
    pushSupported() ? Notification.permission : "denied",
  );

  useEffect(() => {
    let alive = true;
    runAutoSync().then((s) => { if (alive) setStatus(s); });
    return () => { alive = false; };
  }, []);

  /** Chamar a partir de um toque do usuário (exigência do iPhone). */
  const subscribeToPush = useCallback(async (force = false): Promise<boolean> => {
    if (!pushSupported()) return false;
    try {
      // Tem que ser a primeira chamada assíncrona do toque, senão o iOS ignora.
      const perm = Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setStatus(perm === "denied" ? "denied" : "off");
        return false;
      }
      setStatus("checking");
      const ok = await ensureSubscription(true, force);
      setStatus(ok ? "on" : "off");
      autoSync = Promise.resolve<PushStatus>(ok ? "on" : "off");
      return ok;
    } catch (err) {
      console.error("[Push] Erro ao ativar:", err);
      setStatus("off");
      return false;
    }
  }, []);

  /** Envia uma notificação de teste só para os aparelhos do usuário logado. */
  const sendTest = useCallback(async (): Promise<PushTestResult> => {
    const { data: { user } } = await getAuthUser();
    if (!user) return { ok: false, message: "Faça login novamente." };

    const { data, error } = await supabase.functions.invoke("manage-push", {
      body: {
        action: "send-notification",
        user_id: user.id,
        title: "Teste de notificação",
        body: "Se você está vendo isto, as notificações do CRM estão funcionando.",
        url: "/admin",
        tag: `test-${Date.now()}`,
      },
    });
    if (error) return { ok: false, message: "O servidor não respondeu ao envio de teste." };

    const results: { ok: boolean; status?: number }[] = data?.results || [];
    if (!results.length) {
      return { ok: false, message: "Nenhum aparelho seu está cadastrado. Toque em \"Ativar\" primeiro." };
    }
    const okCount = results.filter((r) => r.ok).length;
    if (okCount > 0) {
      return { ok: true, message: `Enviada para ${okCount} aparelho${okCount > 1 ? "s" : ""}. Deve chegar em alguns segundos.` };
    }
    const codes = results.map((r) => r.status ?? "erro").join(", ");
    return { ok: false, message: `A Apple/Google recusou o envio (código ${codes}). Toque em "Reativar" e teste de novo.` };
  }, []);

  return {
    permission,
    status,
    isSubscribed: status === "on",
    subscribeToPush,
    sendTest,
  };
}
