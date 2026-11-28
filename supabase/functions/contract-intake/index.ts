// ============================================================================
// contract-intake  (verify_jwt = false)
// Link global público de contrato. Um único link fixo que qualquer cliente
// preenche. Ao enviar, esta função:
//   1. salva a submissão (dados + documentos) ANTES de qualquer coisa;
//   2. normaliza o telefone e localiza/atualiza/cria o cliente (com log);
//   3. vincula visita (mais recente) e lead pelo telefone;
//   4. resolve a origem do lead por prioridade;
//   5. cria o contrato + registro de assinatura (fluxo /assinar/:slug existente);
//   6. anexa os documentos ao contrato (tabela + bucket `documents`);
//   7. (opcional) valida documentos via OpenAI (mesmo padrão do parse-receipt).
// Nunca perde dados: submissão e documentos são persistidos mesmo se a criação
// do contrato falhar (status = "pendente de correção" / "erro na criação").
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10MB por arquivo
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// ── Telefone ────────────────────────────────────────────────────────────────
/** Só dígitos. */
function onlyDigits(s: string): string {
  return (s || "").replace(/\D/g, "");
}
/** Canonicaliza um telefone BR removendo +55/55 e prefixos, retornando DDD+numero. */
function canonicalPhone(raw: string): string {
  let d = onlyDigits(raw);
  if (d.startsWith("0055")) d = d.slice(4);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  // remove zero à esquerda de DDD (ex: 011 -> 11)
  if (d.length === 12 && d.startsWith("0")) d = d.slice(1);
  return d;
}
/** Chaves de comparação (canônico + últimos 8 dígitos) para casar variações. */
function phoneKeys(raw: string): string[] {
  const c = canonicalPhone(raw);
  const keys = new Set<string>();
  if (c) {
    keys.add(c);
    if (c.length >= 8) keys.add(c.slice(-8));
    if (c.length >= 10) keys.add(c.slice(-10));
    if (c.length >= 11) keys.add(c.slice(-11));
  }
  return [...keys];
}
function phoneMatches(a: string, b: string): boolean {
  const ka = phoneKeys(a);
  const kb = phoneKeys(b);
  return ka.some((k) => kb.includes(k));
}

// ── Slug ────────────────────────────────────────────────────────────────────
function makeSlug(name: string): string {
  return (name || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function makeProtocol(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `LMN-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${rand}`;
}

// ── Dono do tenant (mesmo padrão do public-booking) ─────────────────────────
async function getOwnerUserId(supabase: ReturnType<typeof createClient>): Promise<string | null> {
  const tries: Array<[string, string]> = [
    ["company_settings", "user_id"],
    ["day_use_settings", "user_id"],
    ["contracts", "user_id"],
    ["clients", "user_id"],
  ];
  for (const [table, col] of tries) {
    try {
      const { data } = await supabase.from(table).select(col).limit(1).maybeSingle();
      const v = (data as Record<string, unknown> | null)?.[col];
      if (v) return v as string;
    } catch (_) { /* tabela pode não existir */ }
  }
  return null;
}

// ── Validação/OCR de documento (opcional, OpenAI vision) ────────────────────
async function classifyDocument(base64: string, mime: string, expected: string) {
  if (!OPENAI_API_KEY || !mime.startsWith("image/")) {
    return { auto: false, doc_type: null, confidence: null, status: "pendente de revisão", note: "IA indisponível para este arquivo" };
  }
  try {
    const prompt = `Você recebe a imagem de um documento enviado por um cliente para confecção de contrato.
Responda APENAS um JSON com:
- "doc_type": um de ["documento_foto","comprovante_residencia","outro"]
- "legible": true/false (a imagem está legível?)
- "confidence": número 0..1
- "has_name": true/false (aparece um nome de pessoa?)
- "has_cpf": true/false (aparece um CPF?)
- "has_address": true/false (aparece um endereço?)
Contexto: o cliente disse que este documento é "${expected}".`;
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } },
          ],
        }],
        max_tokens: 300,
        temperature: 0,
      }),
    });
    const data = await res.json();
    const txt = data?.choices?.[0]?.message?.content || "{}";
    const clean = txt.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);
    const conf = typeof parsed.confidence === "number" ? parsed.confidence : 0;
    const legible = parsed.legible !== false;
    const status = legible && conf >= 0.6 ? "validado automaticamente" : "pendente de revisão";
    return { auto: true, doc_type: parsed.doc_type || null, confidence: conf, legible, has_name: !!parsed.has_name, has_cpf: !!parsed.has_cpf, has_address: !!parsed.has_address, status };
  } catch (e) {
    return { auto: false, doc_type: null, confidence: null, status: "pendente de revisão", note: "Falha na análise automática" };
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(",") ? b64.split(",")[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// ============================================================================
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // stages devolvidos para o loading do cliente
  const stages: Record<string, string> = {
    recebendo: "aguardando",
    validando: "aguardando",
    preparando: "aguardando",
    enviando: "aguardando",
  };

  let submissionId: string | null = null;
  let protocol = makeProtocol();

  const log = async (event: string, oldData: unknown, newData: unknown, userId: string | null) => {
    if (!submissionId) return;
    try {
      await supabase.from("contract_intake_logs").insert({
        submission_id: submissionId, user_id: userId, event,
        old_data: oldData ?? null, new_data: newData ?? null,
        source: "formulário público de contrato",
      });
    } catch (_) { /* best effort */ }
  };
  const setStatus = async (status: string, patch: Record<string, unknown> = {}) => {
    if (!submissionId) return;
    try { await supabase.from("contract_intake_submissions").update({ status, ...patch }).eq("id", submissionId); } catch (_) {}
  };

  try {
    const body = await req.json().catch(() => ({} as Record<string, unknown>));

    // Honeypot anti-spam: campo oculto que humanos não preenchem.
    if (body.website || body.hp_field) {
      return json({ error: "spam" }, 400);
    }

    const action = (body.action as string) || "submit";

    // ─────────────────────────────────────────────────────────────────────
    // action = "submit" (principal)
    // ─────────────────────────────────────────────────────────────────────
    if (action === "submit") {
      const personal = (body.personal || {}) as Record<string, any>;
      const event = (body.event || {}) as Record<string, any>;
      const documents = (Array.isArray(body.documents) ? body.documents : []) as Array<any>;

      const name = (personal.name || "").trim();
      const phone = (personal.phone || "").trim();

      if (!name || !phone) {
        return json({ error: "Nome e telefone/WhatsApp são obrigatórios." }, 400);
      }

      const ownerUserId = await getOwnerUserId(supabase);
      const normalized = canonicalPhone(phone);

      // ── STAGE 1: Recebendo informações — SALVA TUDO ANTES DE PROCESSAR ──
      stages.recebendo = "carregando";
      const insertPayload = {
        protocol,
        user_id: ownerUserId,
        status: "recebendo informações",
        name,
        cpf: personal.cpf || null,
        rg: personal.rg || null,
        birth_date: personal.birth_date || null,
        phone,
        normalized_phone: normalized,
        email: personal.email || null,
        cep: personal.cep || null,
        address: personal.address || null,
        address_street: personal.address_street || null,
        address_number: personal.address_number || null,
        address_complement: personal.address_complement || null,
        address_neighborhood: personal.address_neighborhood || null,
        address_city: personal.address_city || null,
        address_state: personal.address_state || null,
        event_type: event.event_type || null,
        event_date: event.event_date || null,
        event_time: event.event_time || null,
        guest_count: event.guest_count != null ? Number(event.guest_count) : null,
        total_value: event.total_value != null && event.total_value !== "" ? Number(event.total_value) : null,
        deposit_value: event.deposit_value != null && event.deposit_value !== "" ? Number(event.deposit_value) : null,
        uses_pool: !!event.uses_pool,
        uses_bbq: !!event.uses_bbq,
        uses_gas: !!event.uses_gas,
        event_notes: event.event_notes || null,
        contract_notes: event.contract_notes || null,
        payload: { personal, event, doc_count: documents.length },
      };

      const { data: sub, error: subErr } = await supabase
        .from("contract_intake_submissions").insert(insertPayload).select().single();
      if (subErr || !sub) {
        console.error("submission insert error:", subErr);
        return json({ error: "Não foi possível registrar seu envio. Tente novamente." }, 500);
      }
      submissionId = sub.id as string;
      stages.recebendo = "concluido";
      await log("submissao_recebida", null, { protocol, doc_count: documents.length }, ownerUserId);

      // ── STAGE 2: Validando documentos (persistidos, upload só após contrato) ──
      stages.validando = "carregando";
      const docResults: any[] = [];
      for (const d of documents) {
        const b64 = d.base64 || d.data || "";
        const mime = (d.mime || d.type || "application/octet-stream") as string;
        const label = (d.name || d.label || "documento") as string;
        const kind = (d.kind || "outro") as string; // documento_foto | comprovante_residencia | outro
        const result: any = {
          kind, label, mime,
          original_name: d.original_name || label,
          status: "enviado",
        };
        if (!b64) { result.status = "recusado"; result.reason = "Arquivo ausente"; docResults.push(result); continue; }
        // tamanho aproximado do base64
        const approxBytes = Math.floor((b64.length * 3) / 4);
        result.size = approxBytes;
        if (approxBytes > MAX_DOC_BYTES) { result.status = "recusado"; result.reason = "Arquivo acima de 10MB"; docResults.push(result); continue; }
        if (!ALLOWED_MIME.includes(mime)) { result.status = "pendente de revisão"; result.reason = "Formato não reconhecido"; }
        // guarda os bytes para upload posterior
        result._b64 = b64;
        // classificação/OCR opcional
        const cls = await classifyDocument(b64, mime, kind);
        result.validation = cls;
        if (result.status === "enviado") result.status = cls.status; // validado automaticamente | pendente de revisão
        docResults.push(result);
      }
      const publicDocValidation = docResults.map(({ _b64, ...rest }) => rest);
      stages.validando = "concluido";
      await setStatus("validando documentos", { doc_validation: publicDocValidation });

      // ── STAGE 3: Preparando contrato (cliente / visita / lead / contrato) ──
      stages.preparando = "carregando";
      await setStatus("preparando contrato");

      let clientId: string | null = null;
      let visitId: string | null = null;
      let leadId: string | null = null;
      let leadOrigin: string | null = null;
      let contractId: string | null = null;
      let contractSlug: string | null = null;
      let clientAction: "criado" | "atualizado" | null = null;

      if (!ownerUserId) {
        // Sem dono configurado: mantém dados salvos, marca pendente.
        stages.preparando = "erro";
        await setStatus("pendente de correção", { error: "Sistema sem usuário/tenant configurado" });
        return json({
          success: true, protocol, stages,
          pending: true,
          message: "Recebemos seus dados, mas encontramos uma pendência para finalizar o contrato. Nossa equipe irá conferir e entrar em contato.",
        });
      }

      // Endereço consolidado
      const fullAddress = personal.address ||
        [personal.address_street, personal.address_number, personal.address_neighborhood, personal.address_city, personal.address_state]
          .filter(Boolean).join(", ");

      // 3.1 — Cliente (match por telefone)
      const { data: existingClients } = await supabase
        .from("clients").select("*").eq("user_id", ownerUserId);
      const match = (existingClients || []).find((c: any) => phoneMatches(c.phone || "", phone));

      // Só atualiza campos enviados (preserva internos)
      const clientFields: Record<string, unknown> = {};
      const put = (k: string, v: unknown) => { if (v !== undefined && v !== null && v !== "") clientFields[k] = v; };
      put("name", name);
      put("cpf", personal.cpf);
      put("phone", phone);
      put("email", personal.email);
      put("address_zip", personal.cep);
      put("address", fullAddress);
      put("address_street", personal.address_street);
      put("address_number", personal.address_number);
      put("address_complement", personal.address_complement);
      put("address_neighborhood", personal.address_neighborhood);
      put("address_city", personal.address_city);
      put("address_state", personal.address_state);

      if (match) {
        clientId = match.id;
        clientAction = "atualizado";
        const before: Record<string, unknown> = {};
        for (const k of Object.keys(clientFields)) before[k] = (match as any)[k];
        try {
          await supabase.from("clients").update(clientFields).eq("id", match.id);
        } catch (e) { console.error("client update err", e); }
        await log("cliente_atualizado", before, clientFields, ownerUserId);
        await setStatus("cliente atualizado");
      } else {
        const { data: newClient, error: cErr } = await supabase.from("clients").insert({
          user_id: ownerUserId,
          notes: `Cliente via formulário público de contrato (protocolo ${protocol})`,
          ...clientFields,
        }).select().single();
        if (cErr || !newClient) {
          console.error("client insert err", cErr);
          stages.preparando = "erro";
          await setStatus("pendente de correção", { error: "Falha ao criar cliente", doc_validation: publicDocValidation });
          return json({ success: true, protocol, stages, pending: true, message: "Recebemos seus dados; nossa equipe irá finalizar seu contrato." });
        }
        clientId = newClient.id;
        clientAction = "criado";
        await log("cliente_criado", null, clientFields, ownerUserId);
        await setStatus("cliente criado");
      }

      // 3.2 — Visita mais recente pelo telefone (ou client_id)
      const { data: visits } = await supabase
        .from("visits").select("*").eq("user_id", ownerUserId)
        .order("visit_date", { ascending: false });
      const visitMatch = (visits || []).find((v: any) =>
        (clientId && v.client_id === clientId) || phoneMatches(v.client_phone || "", phone));
      if (visitMatch) {
        visitId = visitMatch.id;
        if (visitMatch.lead_source) leadOrigin = visitMatch.lead_source;
        await log("visita_vinculada", null, { visit_id: visitId, visit_date: visitMatch.visit_date, lead_source: visitMatch.lead_source }, ownerUserId);
        await setStatus("visita vinculada");
      }

      // 3.3 — Lead pelo telefone
      let leadMatch: any = null;
      try {
        const { data: leads } = await supabase
          .from("leads").select("*").eq("user_id", ownerUserId)
          .order("updated_at", { ascending: false });
        leadMatch = (leads || []).find((l: any) => phoneMatches(l.phone || "", phone));
      } catch (_) { /* tabela leads pode ter escopo diferente */ }
      if (leadMatch) {
        leadId = leadMatch.id;
        // prioridade de origem: visita realizada > lead > cliente > formulário
        if (!leadOrigin && leadMatch.origin) leadOrigin = leadMatch.origin;
        await log("lead_vinculado", null, { lead_id: leadId, origin: leadMatch.origin }, ownerUserId);
        await setStatus("lead vinculado");
      }
      // fallback origem: cliente
      if (!leadOrigin && match && (match as any).utm_source) leadOrigin = (match as any).utm_source;

      // 3.4 — Contrato (só se há dados mínimos do evento)
      const eventType = event.event_type || null;
      const eventDate = event.event_date || null;
      const eventTime = event.event_time || "";
      let contractPending = false;

      if (eventDate && eventType) {
        const total = insertPayload.total_value ? Number(insertPayload.total_value) : 0;
        let depositValue = insertPayload.deposit_value ? Number(insertPayload.deposit_value) : 0;
        let depositPercent = total > 0 && depositValue > 0 ? Math.round((depositValue / total) * 100) : 50;
        if (!depositValue && total > 0) { depositPercent = 50; depositValue = (total * depositPercent) / 100; }

        const { data: contract, error: kErr } = await supabase.from("contracts").insert({
          user_id: ownerUserId,
          client_id: clientId,
          visit_id: visitId,
          event_type: eventType,
          event_date: eventDate,
          event_time: eventTime,
          rental_type: "Locação (1 dia)",
          guest_count: insertPayload.guest_count || 0,
          total_value: total,
          deposit_percent: depositPercent,
          deposit_value: depositValue,
          remaining_value: Math.max(total - depositValue, 0),
          status: "awaiting_signature",
          payment_status: "pending",
          source: leadOrigin || "Formulário público de contrato",
        } as any).select().single();

        if (kErr || !contract) {
          console.error("contract insert err", kErr);
          contractPending = true;
        } else {
          contractId = contract.id;
          // vincula lead ao contrato, se houver
          if (leadId) { try { await supabase.from("leads").update({ contract_id: contractId }).eq("id", leadId); } catch (_) {} }
          // registro de assinatura (fluxo /assinar/:slug existente)
          let slug = makeSlug(name) || `contrato-${contract.id.slice(0, 6)}`;
          const { data: collide } = await supabase.from("contract_signatures").select("id").eq("slug", slug).limit(1);
          if (collide && collide.length > 0) slug = `${slug}-${contract.id.slice(0, 6)}`;
          await supabase.from("contract_signatures").insert({
            contract_id: contract.id,
            client_name: name,
            client_phone: phone,
            client_cpf: personal.cpf || null,
            client_address: fullAddress || "",
            event_date: eventDate,
            event_type: eventType,
            total_value: total,
            deposit_percent: depositPercent,
            rental_type: "Locação (1 dia)",
            user_id: ownerUserId,
            slug,
          } as any);
          contractSlug = slug;
          await log("contrato_criado", null, { contract_id: contractId, slug }, ownerUserId);
        }
      } else {
        contractPending = true;
      }
      stages.preparando = contractId ? "concluido" : "erro";
      if (contractId) await setStatus("contrato criado", { contract_id: contractId, client_id: clientId, visit_id: visitId, lead_id: leadId, lead_origin: leadOrigin });

      // ── STAGE 4: Enviando para assinatura — anexa documentos ao contrato ──
      stages.enviando = "carregando";
      const attachTarget = contractId; // se null, guardamos em intake/<protocol>
      const savedDocs: any[] = [];
      for (const r of docResults) {
        if (!r._b64) continue;
        try {
          const extFromMime: Record<string, string> = {
            "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
            "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf",
          };
          const ext = extFromMime[r.mime] || "bin";
          const bytes = base64ToBytes(r._b64);
          const path = attachTarget
            ? `${ownerUserId}/${attachTarget}/${r.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`
            : `intake/${protocol}/${r.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
          const { error: upErr } = await supabase.storage.from("documents").upload(path, bytes, { contentType: r.mime, upsert: false });
          if (upErr) { console.error("doc upload err", upErr); continue; }
          if (attachTarget) {
            await supabase.from("documents").insert({
              user_id: ownerUserId,
              contract_id: attachTarget,
              name: r.label,
              type: r.kind,
              file_name: path,
            });
          }
          savedDocs.push({ ...(({ _b64, ...rest }) => rest)(r), file_name: path, attached: !!attachTarget });
        } catch (e) { console.error("doc save err", e); }
      }
      // atualiza doc_validation com caminhos finais
      await setStatus(contractId ? "documentos vinculados ao contrato" : "pendente de correção", {
        doc_validation: savedDocs.length ? savedDocs : publicDocValidation,
      });
      if (contractId) await log("documentos_vinculados", null, savedDocs.map((d) => ({ file_name: d.file_name, kind: d.kind, status: d.status })), ownerUserId);

      // ── Finalização ──
      if (contractId) {
        stages.enviando = "concluido";
        await setStatus("finalizado", { contract_id: contractId });
        return json({
          success: true, protocol, stages,
          contract_slug: contractSlug,
          message: "Tudo certo! Seus dados foram recebidos e seu contrato será encaminhado para assinatura.",
        });
      } else {
        stages.enviando = "erro";
        await setStatus("pendente de correção", { error: contractPending ? "Dados do evento insuficientes para gerar o contrato automaticamente" : "Falha ao criar contrato" });
        return json({
          success: true, protocol, stages, pending: true,
          message: "Recebemos seus dados, mas encontramos uma pendência para finalizar o contrato. Nossa equipe irá conferir e entrar em contato.",
        });
      }
    }

    return json({ error: "Ação desconhecida" }, 400);
  } catch (err) {
    console.error("contract-intake fatal:", err);
    // dados já salvos ficam preservados; só sinalizamos erro no fluxo.
    if (submissionId) await setStatus("erro na criação", { error: String(err) });
    return json({
      success: false, protocol, stages,
      error: "Recebemos seus dados, mas encontramos uma pendência para finalizar o contrato. Nossa equipe irá conferir e entrar em contato.",
    }, 200);
  }
});
