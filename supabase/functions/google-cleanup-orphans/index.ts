// google-cleanup-orphans (verify_jwt = false)
// Remove do Google Agenda TODOS os eventos marcados como CRM (crm=lamonie) que
// NÃO correspondem a um contrato/visita ATIVO — inclusive órfãos de contratos
// excluídos/cancelados e eventos sem contract_id (que a limpeza antiga deixava
// passar). Também limpa google_event_id em registros que apontam para eventos
// removidos. Registra o resultado em google_sync_logs.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;

const UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

function extractContractId(ev: any): string | null {
  const p = ev?.extendedProperties?.private || {};
  if (p.contract_id) return String(p.contract_id);
  const m = String(ev?.description || "").match(/ID Contrato:\s*([0-9a-f-]{36})/i);
  return m?.[1] || null;
}
function extractVisitId(ev: any): string | null {
  const p = ev?.extendedProperties?.private || {};
  if (p.visit_id) return String(p.visit_id);
  const m = String(ev?.description || "").match(/ID Visita:\s*([0-9a-f-]{36})/i);
  return m?.[1] || null;
}

async function getValidToken(supabase: any, settings: any): Promise<string> {
  const expiresAt = settings.token_expires_at ? new Date(settings.token_expires_at) : null;
  if (!expiresAt || expiresAt.getTime() - Date.now() < 5 * 60 * 1000) {
    if (!settings.refresh_token) throw new Error("Sem refresh_token");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: settings.refresh_token, grant_type: "refresh_token",
      }),
    });
    const t = await res.json();
    if (!res.ok || !t.access_token) throw new Error("Falha ao renovar token: " + JSON.stringify(t));
    await supabase.from("google_settings").update({
      access_token: t.access_token,
      token_expires_at: new Date(Date.now() + (t.expires_in || 3600) * 1000).toISOString(),
    }).eq("user_id", settings.user_id);
    return t.access_token;
  }
  return settings.access_token;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
  try {
    const { data: settingsList } = await supabase.from("google_settings").select("*").eq("is_connected", true);
    if (!settingsList || settingsList.length === 0) return json({ ok: true, note: "Nenhuma conta Google conectada", deleted: 0 });

    const now = new Date();
    const timeMin = new Date(now.getFullYear() - 1, 0, 1).toISOString();
    const timeMax = new Date(now.getFullYear() + 3, 11, 31, 23, 59, 59).toISOString();

    let totalDeleted = 0;
    const deletedInfo: any[] = [];

    for (const settings of settingsList) {
      const token = await getValidToken(supabase, settings);
      const calendarId = settings.calendar_id || "primary";

      // Registros ATIVOS (o que deve PERMANECER no Google)
      const { data: activeContracts } = await supabase.from("contracts").select("id")
        .eq("user_id", settings.user_id).not("status", "in", '("cancelled","expired")');
      const { data: activeVisits } = await supabase.from("visits").select("id")
        .eq("user_id", settings.user_id).neq("status", "Cancelada");
      const activeContractIds = new Set((activeContracts || []).map((c: any) => c.id));
      const activeVisitIds = new Set((activeVisits || []).map((v: any) => v.id));

      // Lista todos os eventos marcados como CRM
      const crmEvents: any[] = [];
      let pageToken = "";
      do {
        const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`);
        url.searchParams.set("privateExtendedProperty", "crm=lamonie");
        url.searchParams.set("singleEvents", "true");
        url.searchParams.set("showDeleted", "false");
        url.searchParams.set("maxResults", "2500");
        url.searchParams.set("timeMin", timeMin);
        url.searchParams.set("timeMax", timeMax);
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json();
        if (!res.ok) throw new Error("Falha ao listar eventos: " + JSON.stringify(body));
        for (const ev of body.items || []) if (ev.status !== "cancelled") crmEvents.push(ev);
        pageToken = body.nextPageToken || "";
      } while (pageToken);

      // Órfãos = evento CRM que não pertence a contrato/visita ativo
      for (const ev of crmEvents) {
        const cid = extractContractId(ev);
        const vid = extractVisitId(ev);
        const belongsActive = (cid && activeContractIds.has(cid)) || (vid && activeVisitIds.has(vid));
        if (belongsActive) continue;

        const targetId = ev.recurringEventId || ev.id;
        const del = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${targetId}`,
          { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
        );
        if (del.status === 204 || del.status === 404 || del.status === 410) {
          totalDeleted++;
          deletedInfo.push({ date: ev.start?.date || ev.start?.dateTime || null, summary: ev.summary || null, contract_id: cid, visit_id: vid });
          // limpa referências no banco
          if (cid) await supabase.from("contracts").update({ google_event_id: null }).eq("google_event_id", ev.id);
          if (vid) await supabase.from("visits").update({ google_event_id: null }).eq("google_event_id", ev.id);
        }
      }

      await supabase.from("google_sync_logs").insert({
        user_id: settings.user_id,
        action: "orphan-purge",
        status: "success",
        message: `Órfãos removidos: ${totalDeleted}. ${JSON.stringify(deletedInfo).slice(0, 900)}`,
      });
    }

    return json({ ok: true, deleted: totalDeleted, events: deletedInfo });
  } catch (e) {
    try {
      await supabase.from("google_sync_logs").insert({ action: "orphan-purge", status: "error", message: String(e) });
    } catch (_) {}
    return json({ ok: false, error: String(e) }, 500);
  }
});
