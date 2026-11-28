import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.3";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const text = (value: unknown, maxLength = 500) =>
  String(value ?? "").trim().slice(0, maxLength);

const makeSlug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

/** Eventos de segunda a quinta no site (ver WEEKDAY_EVENTS_ENABLED no front). */
const WEEKDAY_EVENTS_ENABLED = false;

/**
 * Promoção de segunda a sexta (fora de feriado) até 28/02/2027: R$ 530, até
 * 100 pessoas — mesma regra de WEEKDAY_PROMO_END em src/lib/venuePricing.ts.
 * Vale pela data do evento; depois dela seg–qui voltam a ficar fechadas.
 */
const WEEKDAY_PROMO_END = "2027-02-28";
const WEEKDAY_PROMO_CAP = 100;

/** Gás do fogão industrial, incluído pela cliente na reserva (GAS_FEE no front). */
const GAS_FEE = 40;

/** Feriados nacionais (fixos + móveis) — cópia de brazilHolidays do front. */
function brazilHolidays(year: number): Set<string> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const add = (d: Date, n: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, month - 1, day));
  const s = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((md) => `${year}-${md}`));
  s.add(iso(add(easter, -2))); s.add(iso(add(easter, -47))); s.add(iso(add(easter, -48))); s.add(iso(add(easter, 60)));
  return s;
}

/** Segunda a quinta que não é feriado nem 24/12 (Natal) nem 31/12 (Réveillon). */
function isClosedWeekday(dateISO: string): boolean {
  const md = dateISO.slice(5);
  if (md === "12-24" || md === "12-31") return false;
  if (dateISO <= WEEKDAY_PROMO_END) return false; // promoção seg–sex
  const [y, m, d] = dateISO.split("-").map(Number);
  const dow = new Date(y, (m || 1) - 1, d || 1).getDay();
  if (dow < 1 || dow > 4) return false;
  return !brazilHolidays(y).has(dateISO);
}

/**
 * Teto de convidados da data — mesma tabela de GUEST_CAP em
 * src/lib/venuePricing.ts. Não existe mais orçamento sob medida para grupos
 * maiores: acima do teto a reserva é recusada.
 */
function guestCapFor(dateISO: string, eventType: string): number {
  const md = dateISO.slice(5);
  if (md === "12-24" || md === "12-31") return 120;
  const [y, m, d] = dateISO.split("-").map(Number);
  const dow = new Date(y, (m || 1) - 1, d || 1).getDay();
  const weekendLike = dow === 0 || dow === 6 || brazilHolidays(y).has(dateISO);
  if (weekendLike) return ["Casamento", "Recepção de casamento"].includes(eventType) ? 130 : 120;
  if (dateISO <= WEEKDAY_PROMO_END) return WEEKDAY_PROMO_CAP; // promoção seg–sex
  if (dow === 5) return 100;
  return 60;
}

/**
 * Regra do sinal (recalculada no servidor, nunca confiando no cliente).
 *
 * Day use (segunda a quinta) nas faixas de R$380 e R$450: pagamento INTEGRAL
 * na reserva (100%). A faixa de R$520 e todas as demais modalidades
 * (sexta, fim de semana, feriado, casamento) seguem com sinal de 50%.
 */
const depositPercentFor = (dateISO: string, totalValue: number): number => {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dow = new Date(y, (m || 1) - 1, d || 1).getDay(); // 0=dom … 6=sáb
  const isDayUse = dow >= 1 && dow <= 4;
  // Promoção de seg–sex (R$ 449 ou R$ 530): sempre sinal de 50%. Sem isto, os
  // R$ 449 de segunda a quinta cairiam na regra do day use (pagamento integral).
  if (isDayUse && dateISO <= WEEKDAY_PROMO_END) return 50;
  return isDayUse && totalValue <= 450 ? 100 : 50;
};

/**
 * Pacote de Réveillon: 31/12 + 01/01 juntos, numa única reserva.
 *
 * `isReveillonDate` reconhece o dia independente do ano (mesma regra do
 * front, em src/lib/venuePricing.ts). `nextJan1` calcula o 1º de janeiro
 * seguinte, que vira `event_date_end` e precisa ficar bloqueado também.
 */
const isReveillonDate = (dateISO: string): boolean => dateISO.slice(5) === "12-31";
const nextJan1 = (dateISO: string): string => {
  const year = Number(dateISO.slice(0, 4));
  return `${year + 1}-01-01`;
};

/** Pacote de Natal: 24/12 + 25/12 numa única reserva (o 25 vira event_date_end). */
const isNatalDate = (dateISO: string): boolean => dateISO.slice(5) === "12-24";

/** SHA-256 em hex minúsculo, como a Conversions API exige. */
async function sha256(valor: string): Promise<string> {
  const bytes = new TextEncoder().encode(valor.trim().toLowerCase());
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Conversions API do Meta para a reserva concluída.
 *
 * Por que no servidor: o Pixel do navegador some quando a pessoa usa
 * bloqueador ou iOS restritivo — justamente parte do tráfego pago. O mesmo
 * `event_id` sai do navegador e daqui, então o Meta conta UM evento.
 *
 * Nunca derruba a reserva: qualquer falha aqui é só log.
 */
async function enviarCapi(
  supabase: any,
  args: {
    userId: string;
    eventId: string;
    eventName: string;
    name: string;
    phone: string;
    email: string;
    value: number;
    eventType: string;
    eventDate: string;
    sourceUrl: string;
    fbp?: string;
    fbc?: string;
    ip?: string;
    userAgent?: string;
  },
): Promise<void> {
  try {
    if (!args.eventId) return;
    const { data: settings } = await supabase
      .from("meta_pixel_settings")
      .select("pixel_id, access_token, capi_enabled, send_value, value_source")
      .eq("user_id", args.userId)
      .maybeSingle();
    if (!settings?.capi_enabled || !settings.access_token || !settings.pixel_id) return;

    const userData: Record<string, unknown> = { country: [await sha256("br")] };
    const digits = args.phone.replace(/\D/g, "");
    if (digits) userData.ph = [await sha256(digits.length <= 11 ? `55${digits}` : digits)];
    if (args.email) userData.em = [await sha256(args.email)];
    if (args.name) {
      const partes = args.name.trim().split(/\s+/);
      if (partes[0]) userData.fn = [await sha256(partes[0])];
      if (partes.length > 1) userData.ln = [await sha256(partes[partes.length - 1])];
    }
    if (args.fbp) userData.fbp = args.fbp;
    if (args.fbc) userData.fbc = args.fbc;
    if (args.ip) userData.client_ip_address = args.ip;
    if (args.userAgent) userData.client_user_agent = args.userAgent;

    const customData: Record<string, unknown> = {
      content_name: `${args.eventType} · ${args.eventDate}`,
      content_category: args.eventType,
    };
    if (settings.send_value !== false) {
      customData.value = args.value;
      customData.currency = "BRL";
    }

    const res = await fetch(
      `https://graph.facebook.com/v19.0/${settings.pixel_id}/events?access_token=${settings.access_token}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: [{
            event_name: args.eventName,
            event_time: Math.floor(Date.now() / 1000),
            event_id: args.eventId,
            action_source: "website",
            event_source_url: args.sourceUrl || "https://espacolamonie.com.br/reservar",
            user_data: userData,
            custom_data: customData,
          }],
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    const resultado = await res.json().catch(() => ({}));
    await supabase.from("meta_event_logs").insert({
      user_id: args.userId,
      event_name: args.eventName,
      event_id: args.eventId,
      status: res.ok ? "sent" : "error",
      payload: resultado,
      error_message: res.ok ? null : String(resultado?.error?.message ?? res.status),
    });
    if (!res.ok) console.error("[public-reserve] CAPI erro", resultado);
  } catch (e) {
    console.error("[public-reserve] CAPI falhou", e);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  let createdClientId: string | null = null;
  let createdContractId: string | null = null;

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const body = await req.json().catch(() => ({}));

    const clientName = text(body.clientName, 200);
    const clientPhone = text(body.clientPhone, 40);
    const clientCpf = text(body.clientCpf, 30);
    const clientEmail = text(body.clientEmail, 320);
    const eventType = text(body.eventType, 200);
    const eventDate = text(body.eventDate, 10);
    const eventTime = text(body.eventTime, 100);
    const guestCount = Number(body.guestCount) || 0;
    const totalValue = Number(body.totalValue) || 0;
    const sessionId = text(body.sessionId, 60) || null;
    const fbEventId = text(body.fbEventId, 80);
    const fbp = text(body.fbp, 200) || undefined;
    const fbc = text(body.fbc, 400) || undefined;
    const fbSourceUrl = text(body.fbSourceUrl, 500);

    if (!clientName || !clientPhone || !eventType || !eventDate || !eventTime || totalValue <= 0) {
      return json({ error: "Campos obrigatórios não preenchidos." }, 400);
    }

    const today = new Date().toISOString().split("T")[0];
    if (eventDate < today) {
      return json({ error: "Não é possível reservar em datas passadas." }, 400);
    }

    // Segunda a quinta (fora de feriado) fechadas no site — mesma regra de
    // isBookableDate em src/lib/venuePricing.ts. Natal e Réveillon seguem.
    if (!WEEKDAY_EVENTS_ENABLED && isClosedWeekday(eventDate)) {
      return json({ error: "No momento só aceitamos reservas de sexta a domingo e feriados." }, 400);
    }

    const guestCap = guestCapFor(eventDate, eventType);
    if (guestCount > guestCap) {
      return json({ error: `Para esta data o limite é de ${guestCap} convidados.` }, 400);
    }

    const reveillon = isReveillonDate(eventDate);
    // Segundo dia dos pacotes: 01/01 no Réveillon, 25/12 no Natal.
    const reveillonEnd = reveillon
      ? nextJan1(eventDate)
      : isNatalDate(eventDate) ? `${eventDate.slice(0, 4)}-12-25` : null;

    // A data pedida não pode colidir com o event_date OU o event_date_end de
    // nenhum outro contrato ativo (um contrato de Réveillon "ocupa" as duas
    // datas, mesmo que event_date de outro contrato caia só numa delas).
    const { data: conflicts, error: conflictError } = await supabase
      .from("contracts")
      .select("id")
      .eq("event_date", eventDate)
      .neq("status", "cancelled")
      .limit(1);
    if (conflictError) throw conflictError;
    if (conflicts?.length) {
      return json({ error: "Esta data acabou de ficar indisponível." }, 409);
    }

    const { data: conflictsByEnd, error: conflictByEndError } = await supabase
      .from("contracts")
      .select("id")
      .eq("event_date_end", eventDate)
      .neq("status", "cancelled")
      .limit(1);
    if (conflictByEndError) throw conflictByEndError;
    if (conflictsByEnd?.length) {
      return json({ error: "Esta data acabou de ficar indisponível." }, 409);
    }

    // Reserva de Réveillon: o 1º de janeiro seguinte também precisa estar
    // livre, tanto como event_date quanto como event_date_end de outro
    // contrato — é a mesma noite que este pacote vai reservar.
    if (reveillonEnd) {
      const { data: nextDayAsStart, error: nextDayAsStartError } = await supabase
        .from("contracts")
        .select("id")
        .eq("event_date", reveillonEnd)
        .neq("status", "cancelled")
        .limit(1);
      if (nextDayAsStartError) throw nextDayAsStartError;
      if (nextDayAsStart?.length) {
        return json({ error: "Esta data acabou de ficar indisponível." }, 409);
      }

      const { data: nextDayAsEnd, error: nextDayAsEndError } = await supabase
        .from("contracts")
        .select("id")
        .eq("event_date_end", reveillonEnd)
        .neq("status", "cancelled")
        .limit(1);
      if (nextDayAsEndError) throw nextDayAsEndError;
      if (nextDayAsEnd?.length) {
        return json({ error: "Esta data acabou de ficar indisponível." }, 409);
      }
    }

    const { data: anyContract, error: ownerError } = await supabase
      .from("contracts")
      .select("user_id")
      .limit(1)
      .maybeSingle();
    if (ownerError) throw ownerError;
    const userId = anyContract?.user_id as string | undefined;
    if (!userId) return json({ error: "Sistema não configurado." }, 500);

    const address = {
      address_street: text(body.addressStreet, 200),
      address_number: text(body.addressNumber, 40),
      address_complement: text(body.addressComplement, 200),
      address_neighborhood: text(body.addressNeighborhood, 200),
      address_city: text(body.addressCity, 200),
      address_state: text(body.addressState, 2).toUpperCase(),
      address_zip: text(body.addressZip, 20),
    };
    const addressFull = [
      address.address_street,
      address.address_number,
      address.address_complement,
      address.address_neighborhood,
      address.address_city,
      address.address_state,
      address.address_zip,
    ].filter(Boolean).join(", ");

    const attribution = {
      utm_source: text(body.utm_source, 300),
      utm_medium: text(body.utm_medium, 300),
      utm_campaign: text(body.utm_campaign, 300),
      utm_content: text(body.utm_content, 500),
      utm_term: text(body.utm_term, 500),
      fbclid: text(body.fbclid, 500),
      meta_campaign_id: text(body.meta_campaign_id, 200),
      meta_adset_id: text(body.meta_adset_id, 200),
      meta_ad_id: text(body.meta_ad_id, 200),
    };

    const normalizedPhone = clientPhone.replace(/\D/g, "");
    const { data: existingClients, error: clientsError } = await supabase
      .from("clients")
      .select("id, phone")
      .eq("user_id", userId);
    if (clientsError) throw clientsError;

    const match = (existingClients ?? []).find(
      (client) => text(client.phone).replace(/\D/g, "") === normalizedPhone,
    );

    let clientId: string;
    if (match) {
      clientId = match.id;
      const { error: updateError } = await supabase
        .from("clients")
        .update({
          name: clientName,
          cpf: clientCpf || undefined,
          email: clientEmail || undefined,
          address: addressFull || undefined,
          ...address,
        })
        .eq("id", clientId);
      if (updateError) throw updateError;
    } else {
      const { data: newClient, error: clientError } = await supabase
        .from("clients")
        .insert({
          user_id: userId,
          name: clientName,
          phone: clientPhone,
          cpf: clientCpf,
          email: clientEmail,
          address: addressFull,
          ...address,
          ...attribution,
          notes: "Reserva pelo site",
        })
        .select("id")
        .single();
      if (clientError || !newClient) throw clientError ?? new Error("Cliente não criado");
      clientId = newClient.id;
      createdClientId = clientId;
    }

    const depositPercent = depositPercentFor(eventDate, totalValue);
    const deposit = Math.round(totalValue * depositPercent) / 100;
    const reservedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    // Gás opcional: só aceita o valor oficial; qualquer outra coisa vira 0.
    const gasFee = Number(body.gasFee) === GAS_FEE ? GAS_FEE : 0;
    const contractRow: Record<string, unknown> = {
        user_id: userId,
        client_id: clientId,
        event_type: eventType,
        event_date: eventDate,
        event_date_end: reveillonEnd,
        event_time: eventTime,
        rental_type: "Locação (1 dia)",
        guest_count: guestCount,
        total_value: totalValue,
        deposit_percent: depositPercent,
        deposit_value: deposit,
        remaining_value: totalValue - deposit,
        status: "awaiting_signature",
        payment_status: "pending",
        source: "Reserva (site)",
        reserved_until: reservedUntil,
        session_id: sessionId,
        ...attribution,
        gas_fee: gasFee,
    };
    let { data: contract, error: contractError } = await supabase
      .from("contracts").insert(contractRow).select("id").single();
    // Se a coluna gas_fee ainda não existe no banco (SQL não rodado), a reserva
    // não pode falhar por isso: grava sem ela — o valor do gás já está no total.
    if (contractError && /gas_fee/.test(String(contractError.message || ""))) {
      delete contractRow.gas_fee;
      ({ data: contract, error: contractError } = await supabase
        .from("contracts").insert(contractRow).select("id").single());
    }
    if (contractError || !contract) throw contractError ?? new Error("Contrato não criado");
    createdContractId = contract.id;

    let slug = makeSlug(clientName) || `reserva-${contract.id.slice(0, 6)}`;
    const { data: collision, error: collisionError } = await supabase
      .from("contract_signatures")
      .select("id")
      .eq("slug", slug)
      .limit(1);
    if (collisionError) throw collisionError;
    if (collision?.length) slug = `${slug}-${contract.id.slice(0, 6)}`;

    const { error: signatureError } = await supabase.from("contract_signatures").insert({
      contract_id: contract.id,
      client_name: clientName,
      client_phone: clientPhone,
      client_cpf: clientCpf || null,
      client_address: addressFull,
      event_date: eventDate,
      event_date_end: reveillonEnd,
      event_type: eventType,
      total_value: totalValue,
      deposit_percent: depositPercent,
      rental_type: "Locação (1 dia)",
      user_id: userId,
      slug,
    });

    if (signatureError) throw signatureError;

    await enviarCapi(supabase, {
      userId,
      eventId: fbEventId,
      eventName: "SubmitApplication",
      name: clientName,
      phone: clientPhone,
      email: clientEmail,
      value: deposit,
      eventType,
      eventDate,
      sourceUrl: fbSourceUrl,
      fbp,
      fbc,
      ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") || undefined,
      userAgent: req.headers.get("user-agent") || undefined,
    });

    console.log("[public-reserve] success", { contractId: contract.id, depositPercent });
    return json({ success: true, slug, contract_id: contract.id });
  } catch (error) {
    if (createdClientId || createdContractId) {
      const cleanup = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      );
      if (createdContractId) {
        await cleanup.from("contracts").delete().eq("id", createdContractId);
      }
      if (createdClientId) {
        await cleanup.from("clients").delete().eq("id", createdClientId);
      }
    }
    console.error("[public-reserve] failed", error);
    return json({ error: "Não foi possível criar o contrato. Tente novamente." }, 500);
  }
});
