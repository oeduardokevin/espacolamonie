import { supabase } from "@/integrations/supabase/client";
import { getUtmForDb } from "@/lib/utmTracker";
import { todayLocalStr } from "@/lib/dateUtils";
import { sharedRequest } from "@/lib/sharedRequest";
import { getAuthUser } from "@/lib/authUser";

const GOOGLE_SYNC_EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/google-calendar-sync`;

// Helper to get current user id
const getUserId = async (): Promise<string> => {
  const { data: { user } } = await getAuthUser();
  if (!user) throw new Error("Usuário não autenticado");
  return user.id;
};

const getSessionHeaders = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sessão expirada. Entre novamente.");
  return {
    Authorization: `Bearer ${session.access_token}`,
    "Content-Type": "application/json",
    apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };
};

// CLIENTS
export const getClients = () => sharedRequest("clients", async () => {
  const { data, error } = await supabase.from("clients").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapClient);
});

export const addClient = async (c: { name: string; cpf: string; phone: string; email?: string; address: string; notes: string; address_street?: string; address_number?: string; address_complement?: string; address_neighborhood?: string; address_city?: string; address_state?: string; address_zip?: string; utm_source?: string }) => {
  const userId = await getUserId();
  const utm = getUtmForDb();
  const source = c.utm_source || "Orgânico";
  const attribution = { ...utm, utm_source: source };
  const { data, error } = await supabase.from("clients").insert({ ...c, ...attribution, user_id: userId } as any).select().single();
  if (error) throw error;
  if (c.utm_source === "Tráfego Pago") {
    import("@/lib/metaPixel").then(({ trackMetaEvent }) => {
      trackMetaEvent("Lead", { phone: c.phone, email: c.email, name: c.name }, {
        content_name: "Cliente cadastrado",
        content_category: "Tráfego Pago",
      }).catch(() => {});
    });
  }
  return mapClient(data);
};

export const updateClient = async (id: string, data: Record<string, any>) => {
  const source = data.utm_source !== undefined ? (data.utm_source || "Orgânico") : undefined;
  const payload = source ? { ...data, utm_source: source } : data;
  const { error } = await supabase.from("clients").update(payload).eq("id", id);
  if (error) throw error;

  if (source) {
    const [visitsResult, contractsResult] = await Promise.all([
      supabase.from("visits").update({ lead_source: source, utm_source: source }).eq("client_id", id),
      supabase.from("contracts").update({ source, utm_source: source }).eq("client_id", id),
    ]);
    if (visitsResult.error) throw visitsResult.error;
    if (contractsResult.error) throw contractsResult.error;
  }
};

export const deleteClient = async (id: string) => {
  const { error } = await supabase.from("clients").delete().eq("id", id);
  if (error) throw error;
};

// CONTRACTS
export const getContracts = () => sharedRequest("contracts", async () => {
  const { data, error } = await supabase.from("contracts").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapContract);
});

export const addContract = async (c: {
  clientId: string; eventType: string; eventDate: string; eventDateEnd?: string;
  rentalType?: string; eventTime?: string;
  extraHours?: number; extraHoursPosition?: string | null;
  gasFee?: number;
  guestCount: number; totalValue: number; depositPercent: number;
  status: string; paymentStatus: string;
  visitId?: string; source?: string;
}) => {
  const userId = await getUserId();
  const depositValue = (c.totalValue * c.depositPercent) / 100;

  // Always prefer the latest persisted client/visit origin over form state.
  let source = "";
  let clientAttribution: Record<string, any> = {};
  let visitAttribution: Record<string, any> = {};
  if (c.clientId) {
    try {
      const { data: clientData } = await supabase
        .from("clients")
        .select("utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid, meta_campaign_id, meta_adset_id, meta_ad_id")
        .eq("id", c.clientId)
        .single();
      if (clientData?.utm_source) source = clientData.utm_source;
      clientAttribution = clientData || {};
    } catch {}
  }
  if (c.visitId) {
    try {
      const { data: visitData } = await supabase
        .from("visits" as any)
        .select("lead_source, utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid, meta_campaign_id, meta_adset_id, meta_ad_id")
        .eq("id", c.visitId)
        .single() as any;
      if (!source && visitData?.lead_source) source = visitData.lead_source;
      visitAttribution = visitData || {};
    } catch {}
  }
  if (!source) source = c.source || "Orgânico";
  const attributionFields = [
    "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
    "fbclid", "meta_campaign_id", "meta_adset_id", "meta_ad_id",
  ];
  const attribution = Object.fromEntries(attributionFields.map((field) => [
    field,
    clientAttribution[field] || visitAttribution[field] || "",
  ]));
  attribution.utm_source = source;

  // Set reserved_until to 24h from now
  const reservedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const row: Record<string, any> = {
    user_id: userId,
    client_id: c.clientId,
    event_type: c.eventType,
    event_date: c.eventDate,
    event_date_end: c.eventDateEnd || null,
    rental_type: c.rentalType || "Locação (1 dia)",
    event_time: c.eventTime || null,
    extra_hours: Number(c.extraHours || 0),
    extra_hours_position: Number(c.extraHours || 0) > 0 ? (c.extraHoursPosition || "after") : null,
    guest_count: c.guestCount,
    total_value: c.totalValue,
    deposit_percent: c.depositPercent,
    deposit_value: depositValue,
    remaining_value: c.totalValue,
    status: c.status,
    payment_status: c.paymentStatus,
    visit_id: c.visitId || null,
    source: source,
    reserved_until: reservedUntil,
    ...attribution,
    gas_fee: Number(c.gasFee || 0),
  };
  let { data, error } = await supabase.from("contracts").insert(row as any).select().single();
  // Banco ainda sem a coluna gas_fee (SQL não rodado): salva sem ela.
  if (error && /gas_fee/.test(error.message || "")) {
    delete row.gas_fee;
    ({ data, error } = await supabase.from("contracts").insert(row as any).select().single());
  }
  if (error) throw error;

  // Track Meta: SubmitApplication — only for paid traffic.
  // InitiateCheckout passou a significar APENAS "começou a reserva no site"
  // (clicou em reservar). Contrato criado é um passo depois, então usa um
  // evento próprio — sem isso o mesmo evento teria dois significados e o
  // Meta otimizaria para o sinal errado.
  if (source === "Tráfego Pago") {
    (async () => {
      try {
        const { data: clientData } = await supabase.from("clients").select("name, phone, email").eq("id", c.clientId).single();
        const { trackMetaEvent } = await import("@/lib/metaPixel");
        await trackMetaEvent("SubmitApplication", {
          phone: clientData?.phone,
          email: clientData?.email,
          name: clientData?.name,
        }, {
          content_name: source || "Direto",
          content_category: c.eventType,
        }, {
          totalValue: c.totalValue,
          depositValue: depositValue,
        });
      } catch {}
    })();
  }

  return mapContract(data);
};

export const deleteContract = async (id: string) => {
  const headers = await getSessionHeaders();
  const res = await fetch(GOOGLE_SYNC_EDGE_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({ action: "delete-contract-permanently", contract_id: id }),
  });

  if (!res.ok) {
    const err = await res.json().catch(async () => ({ error: await res.text().catch(() => "") }));
    throw new Error(err.error || "Falha ao excluir contrato definitivamente");
  }
};

export const getContractsByClient = async (clientId: string) => {
  const { data, error } = await supabase.from("contracts").select("id, status").eq("client_id", clientId);
  if (error) throw error;
  return data || [];
};

export const updateContract = async (id: string, updates: Record<string, any>) => {
  // Map camelCase to snake_case
  const mapped: Record<string, any> = {};
  const keyMap: Record<string, string> = {
    clientId: "client_id", eventType: "event_type", eventDate: "event_date",
    eventDateEnd: "event_date_end", rentalType: "rental_type",
    eventTime: "event_time", guestCount: "guest_count", totalValue: "total_value",
    extraHours: "extra_hours", extraHoursPosition: "extra_hours_position",
    gasFee: "gas_fee",
    depositPercent: "deposit_percent", depositValue: "deposit_value",
    remainingValue: "remaining_value", paymentStatus: "payment_status",
    cancelledAt: "cancelled_at", cancelledBy: "cancelled_by",
    visitId: "visit_id", source: "source",
    reservedUntil: "reserved_until",
  };
  const dateFields = new Set(["event_date", "event_date_end", "cancelled_at", "reserved_until"]);
  for (const [k, v] of Object.entries(updates)) {
    const dbKey = keyMap[k] || k;
    // Convert empty strings to null for date/timestamp columns to avoid Postgres errors
    if (dateFields.has(dbKey) && (v === "" || v === undefined)) {
      mapped[dbKey] = null;
    } else {
      mapped[dbKey] = v;
    }
  }

  // Handle cancellation — remove associated payments
  if (updates.status === "cancelled") {
    await supabase.from("payments").delete().eq("contract_id", id);
    mapped.payment_status = "pending";
    mapped.remaining_value = 0;
  }

  // Payment status changed — preserve existing payments, only add the difference
  if (updates.paymentStatus !== undefined && updates.status !== "cancelled") {
    const userId = await getUserId();

    const contractRes = await supabase.from("contracts").select("*").eq("id", id).single();
    if (contractRes.data) {
      const contract = mapContract(contractRes.data);

      // Get current total paid (preserve historical payments)
      const { data: existingPayments } = await supabase.from("payments").select("amount").eq("contract_id", id);
      const currentPaid = (existingPayments || []).reduce((s, p) => s + Number(p.amount || 0), 0);

      if (updates.paymentStatus === "deposit_paid") {
        const depositValue = (contract.totalValue * contract.depositPercent) / 100;
        const diff = depositValue - currentPaid;
        if (diff > 0.009) {
          await supabase.from("payments").insert({
            user_id: userId, contract_id: id, amount: diff,
            date: todayLocalStr(),
            description: currentPaid > 0 ? "Complemento do sinal" : "Sinal pago automaticamente",
          });
        }
        // If currentPaid already >= depositValue, do not delete or alter history
        const newTotal = Math.max(currentPaid, depositValue);
        mapped.remaining_value = Math.max(0, contract.totalValue - newTotal);

        // Track Meta: Purchase — only for paid traffic
        if (contract.source === "Tráfego Pago") {
          (async () => {
            try {
              const { data: clientData } = await supabase.from("clients").select("name, phone, email").eq("id", contract.clientId).single();
              const { trackMetaEvent } = await import("@/lib/metaPixel");
              await trackMetaEvent("Purchase", {
                phone: clientData?.phone,
                email: clientData?.email,
                name: clientData?.name,
              }, {
                content_name: contract.eventType,
              }, {
                totalValue: contract.totalValue,
                depositValue: depositValue,
                receivedValue: diff > 0.009 ? diff : depositValue,
              });
            } catch {}
          })();
        }
      } else if (updates.paymentStatus === "paid_full") {
        const diff = contract.totalValue - currentPaid;
        if (diff > 0.009) {
          await supabase.from("payments").insert({
            user_id: userId, contract_id: id, amount: diff,
            date: todayLocalStr(),
            description: currentPaid > 0 ? "Pagamento do valor restante" : "Pagamento total registrado automaticamente",
          });
        }
        mapped.remaining_value = 0;
      } else if (updates.paymentStatus === "pending") {
        // Reverting to pending clears history
        await supabase.from("payments").delete().eq("contract_id", id);
        mapped.remaining_value = contract.totalValue;
      }
    }
  }

  let { error } = await supabase.from("contracts").update(mapped).eq("id", id);
  // Banco ainda sem a coluna gas_fee (SQL não rodado): salva o resto.
  if (error && "gas_fee" in mapped && /gas_fee/.test(error.message || "")) {
    delete mapped.gas_fee;
    ({ error } = await supabase.from("contracts").update(mapped).eq("id", id));
  }
  if (error) throw error;
};

// PAYMENTS
export const getPayments = () => sharedRequest("payments", async () => {
  const { data, error } = await supabase.from("payments").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapPayment);
});

export const addPayment = async (p: { contractId: string; amount: number; date: string; description: string }) => {
  const userId = await getUserId();
  const { data, error } = await supabase.from("payments").insert({
    user_id: userId,
    contract_id: p.contractId,
    amount: p.amount,
    date: p.date,
    description: p.description,
  }).select().single();
  if (error) throw error;

  // O contrato (remaining_value/payment_status) é recalculado automaticamente pelo
  // gatilho tg_recalc_contract_payment no banco — FONTE ÚNICA da verdade. Aqui só
  // lemos os pagamentos para o tracking de conversão (não atualizamos o contrato).
  const allPayments = await supabase.from("payments").select("amount").eq("contract_id", p.contractId);
  const contractRes = await supabase.from("contracts").select("total_value, deposit_value, source, utm_source, client_id, event_type").eq("id", p.contractId).single();

  if (allPayments.data && contractRes.data) {
    const totalPaid = allPayments.data.reduce((s, pay) => s + Number(pay.amount), 0);

    // Send Purchase only on the first received payment for a paid-traffic contract.
    const wasFirstPayment = Math.abs(totalPaid - Number(p.amount)) < 0.009;
    if (wasFirstPayment && isPaidTrafficSource(contractRes.data.source || contractRes.data.utm_source)) {
      try {
        const { data: clientData } = await supabase
          .from("clients")
          .select("name, phone, email")
          .eq("id", contractRes.data.client_id)
          .single();
        const { trackMetaEvent } = await import("@/lib/metaPixel");
        await trackMetaEvent("Purchase", {
          phone: clientData?.phone,
          email: clientData?.email,
          name: clientData?.name,
        }, {
          content_name: contractRes.data.event_type,
        }, {
          totalValue: Number(contractRes.data.total_value),
          depositValue: Number(contractRes.data.deposit_value),
          receivedValue: Number(p.amount),
        });
      } catch {}
    }
  }

  return mapPayment(data);
};

function isPaidTrafficSource(source?: string | null) {
  const normalized = (source || "").toLocaleLowerCase("pt-BR");
  return normalized.includes("tráfego pago") || normalized.includes("trafego pago") ||
    normalized.includes("facebook") || normalized.includes("meta");
}

// DOCUMENTS
export const getDocuments = async () => {
  const { data, error } = await supabase.from("documents").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapDocument);
};

export const addDocumentFromBlob = async (d: { contractId: string; name: string; type: string; file: File }) => {
  return addDocument(d);
};

export const addDocument = async (d: { contractId: string; name: string; type: string; file: File }) => {
  const userId = await getUserId();
  const fileExt = d.file.name.split(".").pop();
  const filePath = `${userId}/${d.contractId}/${Date.now()}.${fileExt}`;

  // Upload file to storage
  const { error: uploadError } = await supabase.storage
    .from("documents")
    .upload(filePath, d.file);
  if (uploadError) throw uploadError;

  // Save document record
  const { data, error } = await supabase.from("documents").insert({
    user_id: userId,
    contract_id: d.contractId,
    name: d.name,
    type: d.type,
    file_name: filePath,
  }).select().single();
  if (error) throw error;
  return mapDocument(data);
};

export const getDocumentSignedUrl = async (filePath: string) => {
  const { data, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(filePath, 3600);
  if (error) throw error;
  return data.signedUrl;
};

export const deleteDocument = async (id: string, filePath: string) => {
  await supabase.storage.from("documents").remove([filePath]);
  const { error } = await supabase.from("documents").delete().eq("id", id);
  if (error) throw error;
};

// EXPENSES
export const getExpenses = () => sharedRequest("expenses", async () => {
  const { data, error } = await supabase.from("expenses").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapExpense);
});

export const addExpense = async (e: { description: string; category: string; amount: number; date: string; is_fixed?: boolean; payment_method?: string; due_date?: string | null; subcategory?: string }) => {
  const userId = await getUserId();
  const { data, error } = await supabase.from("expenses").insert({ ...e, user_id: userId }).select().single();
  if (error) throw error;
  return mapExpense(data);
};

// ─── Recurring (fixed) expense templates ──────────────────────────────────
export interface RecurringExpense {
  id: string; description: string; category: string; amount: number;
  dueDay: number; paymentMethod: string; active: boolean;
  totalInstallments: number | null; paidInstallments: number; lastPaidMonth: string | null;
}
const mapRecurring = (r: any): RecurringExpense => ({
  id: r.id, description: r.description, category: r.category, amount: Number(r.amount),
  dueDay: r.due_day, paymentMethod: r.payment_method, active: r.active,
  totalInstallments: r.total_installments || null, paidInstallments: r.paid_installments || 0,
  lastPaidMonth: r.last_paid_month || null,
});

export const getRecurringExpenses = async (): Promise<RecurringExpense[]> => {
  const { data, error } = await (supabase.from("recurring_expenses" as any) as any).select("*").order("description");
  if (error) throw error;
  return (data || []).map(mapRecurring);
};

export const addRecurringExpense = async (e: { description: string; category: string; amount: number; due_day: number; payment_method: string; total_installments?: number | null }) => {
  const userId = await getUserId();
  const { data, error } = await (supabase.from("recurring_expenses" as any) as any).insert({ ...e, user_id: userId }).select().single();
  if (error) throw error;
  return mapRecurring(data);
};

export const updateRecurringExpense = async (id: string, updates: Record<string, any>) => {
  const { error } = await (supabase.from("recurring_expenses" as any) as any).update({ ...updates, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
};

export const deleteRecurringExpense = async (id: string) => {
  const { error } = await (supabase.from("recurring_expenses" as any) as any).delete().eq("id", id);
  if (error) throw error;
};

/** Months (YYYY-MM) for which a template was already launched. */
export const getRecurringRuns = async (month: string): Promise<Set<string>> => {
  const { data } = await (supabase.from("recurring_expense_runs" as any) as any).select("recurring_id").eq("month", month);
  return new Set(((data as any[]) || []).map((r) => r.recurring_id));
};

/** Pay a recurring expense for a month and advance its installment counter atomically. */
export const launchRecurring = async (tpl: RecurringExpense, month: string, amount: number) => {
  const { data, error } = await (supabase.rpc as any)("pay_recurring_expense", {
    p_recurring_id: tpl.id,
    p_month: month,
    p_amount: amount,
  });
  if (error) throw error;
  return mapExpense(data);
};

export const deleteExpense = async (id: string) => {
  const { error } = await supabase.from("expenses").delete().eq("id", id);
  if (error) throw error;
};

export const updateExpense = async (
  id: string,
  updates: Partial<{
    description: string;
    category: string;
    amount: number;
    date: string;
    due_date: string | null;
    paid: boolean;
    paid_date: string | null;
    employee_id: string | null;
    subcategory: string;
    parent_expense_id: string | null;
  }>
) => {
  const { error } = await supabase.from("expenses").update(updates as any).eq("id", id);
  if (error) throw error;
};

export const markExpensePaid = async (id: string, paidDate: string) => {
  const { error } = await supabase.from("expenses").update({ paid: true, paid_date: paidDate } as any).eq("id", id);
  if (error) throw error;
};

export const markExpensesPaidBulk = async (ids: string[], paidDate: string) => {
  if (!ids.length) return;
  const { error } = await supabase.from("expenses").update({ paid: true, paid_date: paidDate } as any).in("id", ids);
  if (error) throw error;
};

export const markExpenseUnpaid = async (id: string) => {
  const { error } = await supabase.from("expenses").update({ paid: false, paid_date: null } as any).eq("id", id);
  if (error) throw error;
};

// MANUAL ENTRIES
export const getManualEntries = () => sharedRequest("manual_entries", async () => {
  const { data, error } = await supabase.from("manual_entries").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapManualEntry);
});

export const addManualEntry = async (e: {
  description: string; category: string; amount: number; date: string;
  paymentMethod: string; notes: string;
}) => {
  const userId = await getUserId();
  const { data, error } = await supabase.from("manual_entries").insert({
    user_id: userId,
    description: e.description,
    category: e.category,
    amount: e.amount,
    date: e.date,
    payment_method: e.paymentMethod,
    notes: e.notes,
  }).select().single();
  if (error) throw error;
  return mapManualEntry(data);
};

export const deleteManualEntry = async (id: string) => {
  const { error } = await supabase.from("manual_entries").delete().eq("id", id);
  if (error) throw error;
};

// FINANCIAL HELPERS — exclude payments from cancelled contracts
export const getActivePayments = async () => {
  const [payments, contracts] = await Promise.all([getPayments(), getContracts()]);
  const cancelledIds = new Set(contracts.filter(c => c.status === "cancelled").map(c => c.id));
  return payments.filter(p => !cancelledIds.has(p.contractId));
};

export const getTotalEntries = async (): Promise<number> => {
  const [activePayments, manual] = await Promise.all([getActivePayments(), getManualEntries()]);
  return activePayments.reduce((s, p) => s + p.amount, 0) + manual.reduce((s, e) => s + e.amount, 0);
};

export const getTotalExpenses = async (): Promise<number> => {
  const expenses = await getExpenses();
  return expenses.reduce((s, e) => s + e.amount, 0);
};

export const getBalance = async (): Promise<number> => {
  const [totalIn, totalOut] = await Promise.all([getTotalEntries(), getTotalExpenses()]);
  return totalIn - totalOut;
};

// Mappers: snake_case DB rows → camelCase app types
function mapClient(row: any) {
  return {
    id: row.id,
    name: row.name,
    cpf: row.cpf || "",
    phone: row.phone || "",
    email: row.email || "",
    address: row.address || "",
    addressStreet: row.address_street || "",
    addressNumber: row.address_number || "",
    addressComplement: row.address_complement || "",
    addressNeighborhood: row.address_neighborhood || "",
    addressCity: row.address_city || "",
    addressState: row.address_state || "",
    addressZip: row.address_zip || "",
    notes: row.notes || "",
    createdAt: row.created_at,
    utmSource: row.utm_source || "",
    utmCampaign: row.utm_campaign || "",
    utmMedium: row.utm_medium || "",
    utmContent: row.utm_content || "",
    utmTerm: row.utm_term || "",
    fbclid: row.fbclid || "",
    metaCampaignId: row.meta_campaign_id || "",
    metaAdsetId: row.meta_adset_id || "",
    metaAdId: row.meta_ad_id || "",
  };
}

function mapContract(row: any) {
  return {
    id: row.id,
    clientId: row.client_id,
    eventType: row.event_type,
    eventDate: row.event_date,
    eventDateEnd: row.event_date_end || undefined,
    rentalType: row.rental_type || "Locação (1 dia)",
    eventTime: row.event_time || "",
    extraHours: Number(row.extra_hours || 0),
    extraHoursPosition: row.extra_hours_position || null,
    gasFee: Number(row.gas_fee || 0),
    guestCount: Number(row.guest_count),
    totalValue: Number(row.total_value),
    depositPercent: Number(row.deposit_percent),
    depositValue: Number(row.deposit_value),
    remainingValue: Number(row.remaining_value),
    status: row.status,
    paymentStatus: row.payment_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
    cancelledAt: row.cancelled_at,
    cancelledBy: row.cancelled_by,
    visitId: row.visit_id || null,
    source: row.source || "",
    utmSource: row.utm_source || "",
    utmCampaign: row.utm_campaign || "",
    utmMedium: row.utm_medium || "",
    utmContent: row.utm_content || "",
    utmTerm: row.utm_term || "",
    fbclid: row.fbclid || "",
    metaCampaignId: row.meta_campaign_id || "",
    metaAdsetId: row.meta_adset_id || "",
    metaAdId: row.meta_ad_id || "",
    paymentChoice: row.payment_choice || "",
    paymentMethodSelected: row.payment_method_selected || "",
    paymentDueDate: row.payment_due_date || "",
    paymentFollowupRequired: row.payment_followup_required || false,
    reservedUntil: row.reserved_until || undefined,
  };
}

function mapPayment(row: any) {
  return {
    id: row.id,
    contractId: row.contract_id,
    amount: Number(row.amount),
    date: row.date,
    description: row.description || "",
    createdAt: row.created_at,
  };
}

function mapDocument(row: any) {
  return {
    id: row.id,
    contractId: row.contract_id,
    name: row.name,
    type: row.type,
    fileName: row.file_name || "",
    createdAt: row.created_at,
  };
}

function mapExpense(row: any) {
  return {
    id: row.id,
    description: row.description,
    category: row.category,
    amount: Number(row.amount),
    date: row.date,
    createdAt: row.created_at,
    paid: !!row.paid,
    paidDate: row.paid_date || null,
    employeeId: row.employee_id || null,
    subcategory: row.subcategory || "",
    parentExpenseId: row.parent_expense_id || null,
    installmentNumber: row.installment_number || null,
    totalInstallments: row.total_installments || null,
  };
}

function mapManualEntry(row: any) {
  return {
    id: row.id,
    description: row.description,
    category: row.category,
    amount: Number(row.amount),
    date: row.date,
    paymentMethod: row.payment_method,
    notes: row.notes || "",
    createdAt: row.created_at,
  };
}
