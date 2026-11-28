import { sharedRequest } from "@/lib/sharedRequest";
import { supabase } from "@/integrations/supabase/client";
import { getUtmForDb } from "@/lib/utmTracker";
import { getAuthUser } from "@/lib/authUser";

const getUserId = async (): Promise<string> => {
  const { data: { user } } = await getAuthUser();
  if (!user) throw new Error("Usuário não autenticado");
  return user.id;
};

export type LeadSource = "Orgânico" | "Tráfego Pago" | "Instagram" | "Facebook" | "Google" | "Indicação" | "Outro";

export const LEAD_SOURCE_OPTIONS: LeadSource[] = [
  "Orgânico", "Tráfego Pago",
];

export interface Visit {
  id: string;
  clientName: string;
  clientPhone: string;
  interestEventDate: string | null;
  visitDate: string;
  visitTime: string;
  notes: string;
  status: string;
  leadSource: LeadSource | string;
  guestCount: number;
  eventTypeDesired: string;
  eventValue: number;
  depositPercent: number;
  clientId: string | null;
  googleEventId: string | null;
  createdAt: string;
  updatedAt: string;
  utmSource: string;
  utmCampaign: string;
  utmMedium: string;
  utmContent: string;
  utmTerm: string;
  fbclid: string;
  metaCampaignId: string;
  metaAdsetId: string;
  metaAdId: string;
  confirmationSlug: string;
  confirmationToken: string;
  confirmedAt: string | null;
}

function mapVisit(row: any): Visit {
  return {
    id: row.id,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    interestEventDate: row.interest_event_date,
    visitDate: row.visit_date,
    visitTime: row.visit_time,
    notes: row.notes || "",
    status: row.status,
    leadSource: row.lead_source || "Orgânico",
    guestCount: row.guest_count || 0,
    eventTypeDesired: row.event_type_desired || "",
    eventValue: Number(row.event_value) || 0,
    depositPercent: Number(row.deposit_percent) || 0,
    clientId: row.client_id || null,
    googleEventId: row.google_event_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    utmSource: row.utm_source || "",
    utmCampaign: row.utm_campaign || "",
    utmMedium: row.utm_medium || "",
    utmContent: row.utm_content || "",
    utmTerm: row.utm_term || "",
    fbclid: row.fbclid || "",
    metaCampaignId: row.meta_campaign_id || "",
    metaAdsetId: row.meta_adset_id || "",
    metaAdId: row.meta_ad_id || "",
    confirmationSlug: row.confirmation_slug || "",
    confirmationToken: row.confirmation_token || "",
    confirmedAt: row.confirmed_at || null,
  };
}

export const getVisits = (): Promise<Visit[]> => sharedRequest("visits", async () => {
  const { data, error } = await supabase
    .from("visits" as any)
    .select("*")
    .order("visit_date", { ascending: true })
    .order("visit_time", { ascending: true });
  if (error) throw error;
  return ((data as any[]) || []).map(mapVisit);
});

export const addVisit = async (v: {
  clientId?: string | null;
  clientName: string;
  clientPhone: string;
  interestEventDate: string | null;
  visitDate: string;
  visitTime: string;
  notes: string;
  leadSource?: LeadSource;
  eventTypeDesired?: string;
  eventValue?: number;
  depositPercent?: number;
  guestCount?: number;
}): Promise<Visit> => {
  const userId = await getUserId();

  // Auto-create or update client
  const phoneClean = v.clientPhone.replace(/\D/g, "").trim();
  let clientId: string | null = null;

  try {
    // Prefer the client explicitly selected in the visit form.
    const selectedClient = v.clientId
      ? (await supabase
          .from("clients")
          .select("id, notes, utm_source")
          .eq("user_id", userId)
          .eq("id", v.clientId)
          .maybeSingle()).data
      : null;

    // Otherwise, reuse a client with the same phone.
    const exactMatch = selectedClient || (await supabase
      .from("clients")
      .select("id, notes, utm_source")
      .eq("user_id", userId)
      .eq("phone", v.clientPhone.trim())
      .limit(1)
      .maybeSingle()).data;

    if (exactMatch) {
      clientId = exactMatch.id;
      const updates: Record<string, any> = {};
      if (!exactMatch.notes && v.notes) updates.notes = v.notes;
      if (v.leadSource) updates.utm_source = v.leadSource;
      if (Object.keys(updates).length > 0) {
        await supabase.from("clients").update(updates).eq("id", clientId);
      }
    } else {
      // Create new client
      const { data: newClient, error: clientError } = await supabase
        .from("clients")
        .insert({
          user_id: userId,
          name: v.clientName.trim(),
          phone: v.clientPhone.trim(),
          notes: v.notes || "",
          utm_source: v.leadSource || "Orgânico",
        })
        .select("id")
        .single();
      if (clientError) {
        console.error("Erro ao criar cliente:", clientError);
      } else if (newClient) {
        clientId = newClient.id;
      }
    }
  } catch (err) {
    console.error("Erro ao buscar/criar cliente:", err);
  }

  const utm = getUtmForDb();
  const { data, error } = await (supabase.from("visits" as any) as any)
    .insert({
      user_id: userId,
      client_name: v.clientName,
      client_phone: v.clientPhone,
      interest_event_date: v.interestEventDate || null,
      visit_date: v.visitDate,
      visit_time: v.visitTime,
      notes: v.notes,
      lead_source: v.leadSource || "Orgânico",
      event_type_desired: v.eventTypeDesired || "",
      event_value: v.eventValue || 0,
      deposit_percent: v.depositPercent || 0,
      guest_count: v.guestCount || 0,
      client_id: clientId,
      ...utm,
      utm_source: v.leadSource || "Orgânico",
    })
    .select()
    .single();
  if (error) throw error;

  // Track Meta: Schedule — only for paid traffic leads
  if (v.leadSource === "Tráfego Pago") {
    import("@/lib/metaPixel").then(({ trackMetaEvent }) => {
      trackMetaEvent("Schedule", { phone: v.clientPhone, name: v.clientName }, {
        content_name: "Visita agendada",
        content_category: v.eventTypeDesired || "",
      }).catch(() => {});
    });
  }

  return mapVisit(data);
};

export const updateVisit = async (id: string, updates: Record<string, any>): Promise<void> => {
  const mapped: Record<string, any> = {};
  const keyMap: Record<string, string> = {
    clientName: "client_name",
    clientPhone: "client_phone",
    interestEventDate: "interest_event_date",
    visitDate: "visit_date",
    visitTime: "visit_time",
    googleEventId: "google_event_id",
    leadSource: "lead_source",
    eventTypeDesired: "event_type_desired",
    eventValue: "event_value",
    depositPercent: "deposit_percent",
    guestCount: "guest_count",
    clientId: "client_id",
    confirmationSlug: "confirmation_slug",
    confirmationToken: "confirmation_token",
    confirmedAt: "confirmed_at",
  };
  for (const [k, v] of Object.entries(updates)) {
    mapped[keyMap[k] || k] = v;
  }
  const { error } = await (supabase.from("visits" as any) as any).update(mapped).eq("id", id);
  if (error) throw error;

  // Sync client origin when leadSource changes
  if (updates.leadSource || updates.lead_source) {
    const newSource = updates.leadSource || updates.lead_source;
    try {
      // Get the visit to find the client_id
      const { data: visit } = await (supabase.from("visits" as any) as any)
        .select("client_id")
        .eq("id", id)
        .single();
      if (visit?.client_id) {
        await supabase.from("clients").update({ utm_source: newSource }).eq("id", visit.client_id);
        await supabase.from("contracts").update({ source: newSource, utm_source: newSource }).eq("client_id", visit.client_id);
      }
      await supabase.from("contracts").update({ source: newSource, utm_source: newSource }).eq("visit_id", id);
    } catch (e) {
      console.error("Erro ao sincronizar origem do cliente:", e);
    }
  }
};

export const deleteVisit = async (id: string): Promise<void> => {
  const { error } = await (supabase.from("visits" as any) as any).delete().eq("id", id);
  if (error) throw error;
};
