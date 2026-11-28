import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Mapa de status daqui -> Finora. "paga" nunca é enviada: quem marca
// recebido é o Finora, via callback (Parte 4 do documento).
const STATUS_MAP: Record<string, string | null> = {
  prevista: "prevista",
  confirmada: "aguardando",
  cancelada: "cancelada",
  paga: null,
};

function formatDateBR(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // Permite tanto "sincronizar tudo que estiver pendente" (chamado pelo botão
  // ou por um gatilho) quanto sincronizar uma comissão específica.
  let onlyCommissionId: string | null = null;
  try {
    const body = await req.json().catch(() => ({}));
    onlyCommissionId = body?.commission_id || null;
  } catch {
    // sem body — sincroniza tudo que estiver pendente
  }

  const { data: settingsRows, error: settingsErr } = await admin
    .from("integration_settings")
    .select("user_id, finora_url, finora_key, enabled")
    .eq("enabled", true);

  if (settingsErr) return json({ ok: false, error: settingsErr.message }, 500);

  const results: any[] = [];

  for (const settings of settingsRows || []) {
    if (!settings.finora_url || !settings.finora_key) continue;

    let query = admin
      .from("employee_commissions")
      .select(
        "id, employee_id, contract_id, units, unit_value, amount, status, due_date, finora_contract_id, finora_synced_at, updated_at, employees:employee_id(finora_enabled)"
      )
      .eq("user_id", settings.user_id)
      .neq("status", "paga");

    if (onlyCommissionId) query = query.eq("id", onlyCommissionId);

    const { data: candidates, error: pendingErr } = await query;
    if (pendingErr) {
      results.push({ user_id: settings.user_id, error: pendingErr.message });
      continue;
    }

    // PostgREST não compara coluna-com-coluna em .lt(), então o filtro
    // "não sincronizado ainda OU mudou depois do último sync" é feito aqui.
    const pending = (candidates || []).filter((row: any) => {
      if (!row.finora_synced_at) return true;
      return new Date(row.finora_synced_at).getTime() < new Date(row.updated_at).getTime();
    });

    for (const row of pending) {
      const employee = (row as any).employees;
      if (!employee?.finora_enabled) continue;

      const finoraStatus = STATUS_MAP[row.status];
      if (!finoraStatus) continue; // "paga" nunca é enviada

      const { data: contract } = await admin
        .from("contracts")
        .select("event_type, event_date, total_value, created_at, client_id")
        .eq("id", row.contract_id)
        .maybeSingle();

      if (!contract) {
        await admin.from("employee_commissions").update({
          finora_sync_error: "Contrato não encontrado",
        }).eq("id", row.id);
        continue;
      }

      const { data: client } = await admin
        .from("clients")
        .select("name")
        .eq("id", contract.client_id)
        .maybeSingle();

      const payload = {
        source: "espacolamonie",
        external_id: row.id,
        client_name: client?.name || "Cliente",
        contract_name: `${contract.event_type} · ${formatDateBR(contract.event_date)}`,
        company: "Espaço Lamonie",
        contract_value: Number(contract.total_value),
        commission_amount: Number(row.amount),
        contract_date: String(contract.created_at).slice(0, 10),
        event_date: contract.event_date,
        expected_payment_date: row.due_date,
        status: finoraStatus,
        external_url: `https://espacolamonie.com.br/contratos/${row.contract_id}`,
        notes: `${row.units} unidade(s) × ${Number(row.unit_value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
      };

      try {
        const resp = await fetch(settings.finora_url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${settings.finora_key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        const respBody = await resp.json().catch(() => ({}));

        if (resp.ok && respBody?.ok) {
          await admin.from("employee_commissions").update({
            finora_contract_id: respBody.contract_id || null,
            finora_synced_at: new Date().toISOString(),
            finora_sync_error: null,
          }).eq("id", row.id);
          results.push({ commission_id: row.id, ok: true, created: respBody.created });
        } else {
          const errMsg = respBody?.message || `HTTP ${resp.status}`;
          await admin.from("employee_commissions").update({ finora_sync_error: errMsg }).eq("id", row.id);
          results.push({ commission_id: row.id, ok: false, error: errMsg });
        }
      } catch (e) {
        const errMsg = e instanceof Error ? e.message : String(e);
        await admin.from("employee_commissions").update({ finora_sync_error: errMsg }).eq("id", row.id);
        results.push({ commission_id: row.id, ok: false, error: errMsg });
      }
    }
  }

  return json({ ok: true, synced: results.filter((r) => r.ok).length, results });
});
