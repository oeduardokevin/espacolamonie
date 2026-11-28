import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-finora-event",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Comparação em tempo constante (evita timing attack no segredo do callback).
function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) diff |= bufA[i] ^ bufB[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  const authHeader = req.headers.get("authorization") || "";
  const providedSecret = authHeader.replace(/^Bearer\s+/i, "").trim();

  const body = await req.json().catch(() => null);
  if (!body?.external_id) return json({ ok: false, error: "external_id ausente" }, 400);

  // Acha a comissão primeiro para saber de qual usuário (dono) validar o segredo.
  const { data: commission, error: findErr } = await admin
    .from("employee_commissions")
    .select("id, user_id, employee_id, contract_id, status, paid_amount")
    .eq("id", body.external_id)
    .maybeSingle();

  if (findErr) return json({ ok: false, error: findErr.message }, 500);
  if (!commission) return json({ ok: false, error: "Comissão não encontrada" }, 404);

  const { data: settings } = await admin
    .from("integration_settings")
    .select("callback_secret")
    .eq("user_id", commission.user_id)
    .maybeSingle();

  if (!settings?.callback_secret || !timingSafeEqual(providedSecret, settings.callback_secret)) {
    return json({ ok: false, error: "Não autorizado" }, 401);
  }

  const receivedAmount = Number(body.received_amount ?? 0);
  const status = String(body.status || "");
  const paid = body.paid === true || status === "recebida";

  // paid_amount é sempre atualizado, independente do status.
  const update: Record<string, unknown> = { paid_amount: receivedAmount, updated_at: new Date().toISOString() };

  if (paid) {
    if (commission.status !== "paga") {
      update.status = "paga";
      update.paid_at = body.received_date || new Date().toISOString().slice(0, 10);
    }
  } else if (status === "parcial") {
    if (commission.status !== "paga") update.status = "confirmada";
  } else if (status === "cancelada") {
    if (commission.status !== "paga") update.status = "cancelada";
  }

  const { error: updErr } = await admin
    .from("employee_commissions")
    .update(update)
    .eq("id", commission.id);

  if (updErr) return json({ ok: false, error: updErr.message }, 500);

  // Lança o pagamento uma única vez — o índice único em commission_id
  // faz reenvios virarem no-op.
  if (paid) {
    const { error: payErr } = await admin.from("employee_payments").insert({
      user_id: commission.user_id,
      employee_id: commission.employee_id,
      commission_id: commission.id,
      amount: receivedAmount,
      date: body.received_date || new Date().toISOString().slice(0, 10),
      description: `Comissão recebida via Finora — ${body.contract_name || ""}`.trim(),
    });
    // Erro 23505 = já existe (reenvio) — não é falha, é o comportamento esperado.
    if (payErr && (payErr as any).code !== "23505") {
      return json({ ok: false, error: payErr.message }, 500);
    }
  }

  // Sempre 200 para eventos processados (mesmo repetidos) — evita retry
  // desnecessário do Finora.
  return json({ ok: true });
});
