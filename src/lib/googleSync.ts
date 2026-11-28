import { supabase } from "@/integrations/supabase/client";

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/google-calendar-sync`;
const RESYNC_TIMES_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resync-contract-times`;

// Converte o evento (que o sync cria como dia inteiro) para o HORÁRIO do evento.
async function syncContractEventTime(contractId: string): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await fetch(RESYNC_TIMES_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ contract_id: contractId }),
    });
  } catch (e) {
    console.warn("syncContractEventTime error:", e);
  }
}

async function getSessionHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  return {
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
  };
}

/**
 * Trigger Google Calendar sync for a contract.
 * Called whenever a contract is created, edited, or status changes (not cancelled).
 * The edge function itself checks if Google is connected — no local pre-check needed.
 */
export async function triggerGoogleSync(contractId: string): Promise<void> {
  try {
    const ctx = await getSessionHeaders();
    if (!ctx) return;
    const res = await fetch(EDGE_URL, {
      method: "POST",
      headers: ctx.headers,
      body: JSON.stringify({ action: "sync-contract", contract_id: contractId }),
    });
    if (!res.ok) {
      console.warn("triggerGoogleSync failed:", await res.text().catch(() => ""));
      return;
    }
    // Ajusta o evento recém-sincronizado para o horário do evento (não dia inteiro).
    await syncContractEventTime(contractId);
  } catch (e) {
    console.warn("triggerGoogleSync error:", e);
  }
}

/**
 * Delete a Google Calendar event when a contract is cancelled.
 * Clears google_event_id on the contract. Silently fails.
 */
export async function deleteGoogleEvent(contractId: string): Promise<void> {
  const ctx = await getSessionHeaders();
  if (!ctx) return;
  const res = await fetch(EDGE_URL, {
    method: "POST",
    headers: ctx.headers,
    body: JSON.stringify({ action: "delete-event", contract_id: contractId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(async () => ({ error: await res.text().catch(() => "") }));
    throw new Error(err.error || "Falha ao remover evento do Google Agenda");
  }
}
