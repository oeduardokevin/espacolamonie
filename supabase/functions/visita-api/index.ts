// ─────────────────────────────────────────────────────────────────────────────
// visita-api — API REST para o bot externo (n8n) agendar visitas.
//
// Autenticação: header `Authorization: Bearer <CRM_BOT_API_KEY>`
//               (também aceita `x-api-key: <CRM_BOT_API_KEY>`).
//
// Endpoints:
//   POST  /functions/v1/visita-api          → cria a visita e devolve o link de confirmação
//   GET   /functions/v1/visita-api?data=YYYY-MM-DD → lista os horários livres do dia
//   (também aceita POST com { "acao": "horarios_livres", "data": "YYYY-MM-DD" })
//
// Reaproveita 100% da lógica de validação/cadastro da função `public-booking`
// (dias permitidos ter/qui, horário 09–21h, anti-duplicidade, Google Calendar,
// notificação push, geração do slug de confirmação).
// ─────────────────────────────────────────────────────────────────────────────

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-api-key, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const API_KEY = Deno.env.get("CRM_BOT_API_KEY") ?? "";
// Domínio público do CRM onde a página de confirmação é servida (/visita/:slug)
const PUBLIC_SITE_URL = (Deno.env.get("PUBLIC_SITE_URL") ?? "https://espacolamonie.com.br").replace(/\/+$/, "");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** Chama a função public-booking internamente (verify_jwt=false). */
async function callPublicBooking(payload: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/public-booking`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Usa a service role (sempre injetada no ambiente) como apikey e bearer.
      // O SUPABASE_ANON_KEY nem sempre é populado dentro da Edge Function.
      apikey: SERVICE_ROLE,
      Authorization: `Bearer ${SERVICE_ROLE}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function syncVisitToGoogle(visitId: string, confirmationToken: string) {
  if (!visitId || !confirmationToken) {
    return { success: false, skipped: true, reason: "Dados da visita incompletos para sincronizar Google Agenda" };
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/google-calendar-sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_ROLE,
      Authorization: `Bearer ${SERVICE_ROLE}`,
    },
    body: JSON.stringify({
      action: "public-sync-visit",
      visit_id: visitId,
      confirmation_token: confirmationToken,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, ...data };
}

function extractApiKey(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  const x = req.headers.get("x-api-key");
  if (x) return x.trim();
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // ── Autenticação por chave de API ──
  if (!API_KEY) {
    return json({ sucesso: false, erro: "API não configurada (CRM_BOT_API_KEY ausente)" }, 500);
  }
  const provided = extractApiKey(req);
  if (!provided || provided !== API_KEY) {
    return json({ sucesso: false, erro: "Não autorizado: chave de API inválida ou ausente" }, 401);
  }

  try {
    const url = new URL(req.url);

    // ── GET → horários livres ──
    if (req.method === "GET") {
      const data = url.searchParams.get("data");
      if (!data) {
        return json({ sucesso: false, erro: "Parâmetro 'data' (YYYY-MM-DD) é obrigatório" }, 400);
      }
      return await horariosLivres(data);
    }

    if (req.method !== "POST") {
      return json({ sucesso: false, erro: "Método não suportado" }, 405);
    }

    const body = await req.json().catch(() => ({} as Record<string, unknown>));

    // ── POST com acao=horarios_livres → horários livres ──
    if (body.acao === "horarios_livres" || body.acao === "horarios-livres") {
      const data = String(body.data ?? "");
      if (!data) {
        return json({ sucesso: false, erro: "Campo 'data' (YYYY-MM-DD) é obrigatório" }, 400);
      }
      return await horariosLivres(data);
    }

    // ── POST → criar visita ──
    return await criarVisita(body);
  } catch (err) {
    console.error("visita-api error:", err);
    return json({ sucesso: false, erro: String(err) }, 500);
  }
});

async function horariosLivres(data: string) {
  const { ok, data: res } = await callPublicBooking({ action: "get-available-slots", date: data });
  if (!ok) {
    return json({ sucesso: false, erro: res?.error || "Erro ao consultar horários" }, 400);
  }
  const slots = Array.isArray(res?.slots) ? res.slots : [];
  const horarios_livres = slots
    .filter((s: { available?: boolean }) => s?.available)
    .map((s: { time: string }) => s.time);
  return json({ sucesso: true, data, horarios_livres, mensagem: res?.message });
}

async function criarVisita(body: Record<string, unknown>) {
  // Mapeia os campos da spec → campos esperados pela public-booking (book-visit)
  const nome_contato = String(body.nome_contato ?? "").trim();
  const telefone = String(body.telefone ?? "").trim();
  const dia_visita = String(body.dia_visita ?? "").trim();
  const horario_visita = String(body.horario_visita ?? "").trim();
  const data_evento = body.data_evento ? String(body.data_evento).trim() : null;
  const tipo_evento = body.tipo_evento ? String(body.tipo_evento).trim() : "";
  const quantidade_pessoas =
    body.quantidade_pessoas != null && body.quantidade_pessoas !== ""
      ? Number(body.quantidade_pessoas)
      : 0;
  const origemRaw = String(body.origem_lead ?? body.lead_source ?? body.origem ?? "").trim();
  const origem_lead = origemRaw === "Tráfego Pago" ? "Tráfego Pago" : "Orgânico";
  const utm_source = String(body.utm_source ?? (origem_lead === "Tráfego Pago" ? "Facebook Ads" : "Instagram") ?? "").trim();
  const utm_medium = String(body.utm_medium ?? "whatsapp").trim();
  const utm_campaign = String(body.utm_campaign ?? "bot-agendamento-visita").trim();

  // Validação de obrigatórios com mensagens claras
  const faltando: string[] = [];
  if (!nome_contato) faltando.push("nome_contato");
  if (!telefone) faltando.push("telefone");
  if (!dia_visita) faltando.push("dia_visita");
  if (!horario_visita) faltando.push("horario_visita");
  if (faltando.length) {
    return json(
      { sucesso: false, erro: `Campos obrigatórios ausentes: ${faltando.join(", ")}` },
      400,
    );
  }

  // Normaliza horário "16:00:00" → "16:00" (book-visit espera HH:MM)
  const horario = horario_visita.slice(0, 5);

  const { ok, status, data: res } = await callPublicBooking({
    action: "book-visit",
    clientName: nome_contato,
    clientPhone: telefone,
    interestEventDate: data_evento,
    guestCount: quantidade_pessoas,
    visitDate: dia_visita,
    visitTime: horario,
    eventTypeDesired: tipo_evento,
    notes: "Agendamento via bot (n8n)",
    lead_source: origem_lead,
    utm_source,
    utm_medium,
    utm_campaign,
  });

  if (!ok || !res?.success) {
    // Repassa o erro de negócio (ex.: dia não permitido, horário ocupado) ao bot
    return json({ sucesso: false, erro: res?.error || "Erro ao agendar visita" }, status || 400);
  }

  const slug = res.visit?.confirmationSlug ?? res.visit?.id;
  const googleSync = await syncVisitToGoogle(res.visit?.id, res.visit?.confirmationToken);
  return json({
    sucesso: true,
    id_visita: res.visit?.id,
    link_confirmacao: `${PUBLIC_SITE_URL}/visita/${slug}`,
    google_agenda: googleSync,
  });
}
