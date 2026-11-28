// ─────────────────────────────────────────────────────────────────────────────
// crm-ai-assistant — Etapas 2/3/4/5 + memória + execução de ações
//
// Chat com memória (ai_messages) + contexto do CRM + detecção de ações (Etapa 4).
// Etapa 5: executa ações CONFIRMADAS pelo usuário (body.confirmAction):
//   - create_expense  → cadastra despesa
//   - create_contract → identifica/atualiza o cliente, cria o contrato e gera o
//                        link de assinatura (/assinar/<slug>)
//   - create_visit    → identifica/atualiza o cliente, agenda a visita e gera o
//                        link de confirmação (/visita/<slug>)
//
// Segurança: autentica o usuário (JWT) e SÓ executa o que ele confirmou no chat.
// Escritas usam service role, sempre com user_id = usuário autenticado.
// ─────────────────────────────────────────────────────────────────────────────

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const OPENAI_MODEL = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";
const PUBLIC_SITE_URL = (Deno.env.get("PUBLIC_SITE_URL") ?? "https://espacolamonie.com.br").replace(/\/+$/, "");
const MAX_MESSAGE_LEN = 4000;
const HISTORY_LIMIT = 20;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function todaySaoPaulo(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const brl = (n: number) => `R$ ${Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const norm = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

function makeSlug(name: string): string {
  return String(name || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-").replace(/^-|-$/g, "");
}

// ── Rótulos legíveis ──
const CONTRACT_STATUS_PT: Record<string, string> = {
  awaiting_documents: "Aguardando documentos", awaiting_signature: "Aguardando assinatura",
  signed: "Assinado", confirmed: "Confirmado", cancelled: "Cancelado", expired: "Expirado",
};
const PAYMENT_STATUS_PT: Record<string, string> = {
  pending: "Pagamento pendente", deposit_paid: "Sinal pago", paid_full: "Quitado",
};
function tally(rows: any[], key: string, labels?: Record<string, string>): string {
  const counts: Record<string, number> = {};
  for (const r of rows) { const k = String(r?.[key] ?? "—"); counts[k] = (counts[k] || 0) + 1; }
  const parts = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${labels?.[k] || k}: ${v}`);
  return parts.length ? parts.join(", ") : "nenhum";
}
function ymd(d: Date) { return d.toISOString().slice(0, 10); }

// ── Retrato COMPLETO do CRM (métricas/relatórios) ──
async function buildCrmContext(supabase: SupabaseClient, today: string): Promise<string> {
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const nextMonthStart = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const in7 = ymd(new Date(new Date(today + "T12:00:00").getTime() + 7 * 86400000));

  const [contractsRes, clientsRes, visitsRes, paymentsRes, expensesRes, paysMonthRes, expMonthRes] = await Promise.all([
    supabase.from("contracts").select("status,payment_status,total_value,remaining_value,event_date,event_type,client_id,is_day_use,created_at"),
    supabase.from("clients").select("id,name,utm_source,created_at"),
    supabase.from("visits").select("status,visit_date,lead_source"),
    supabase.from("payments").select("amount,date"),
    supabase.from("expenses").select("amount,paid,date"),
    supabase.from("payments").select("amount").gte("date", monthStart).lt("date", nextMonthStart),
    supabase.from("expenses").select("amount,paid").gte("date", monthStart).lt("date", nextMonthStart),
  ]);

  const contracts = contractsRes.data || [];
  const clients = clientsRes.data || [];
  const visits = visitsRes.data || [];
  const payments = paymentsRes.data || [];
  const sum = (arr: any[], k = "amount") => arr.reduce((s: number, r: any) => s + Number(r?.[k] || 0), 0);

  // Financeiro
  const recebidoMes = sum(paysMonthRes.data || []);
  const despMonth = expMonthRes.data || [];
  const despesasMes = sum(despMonth);
  const despesasPagasMes = sum(despMonth.filter((e: any) => e.paid));
  const despesasApagarMes = despesasMes - despesasPagasMes;
  const recebidoTotal = sum(payments);
  const ativos = contracts.filter((c: any) => c.status !== "cancelled" && c.status !== "expired");
  const aReceber = ativos.reduce((s: number, c: any) => s + Number(c.remaining_value || 0), 0);
  const valorContratosAtivos = ativos.reduce((s: number, c: any) => s + Number(c.total_value || 0), 0);

  const nomePorId: Record<string, string> = {};
  for (const c of clients) nomePorId[c.id] = c.name;
  const proximos = contracts
    .filter((c: any) => c.event_date && c.event_date >= today && c.status !== "cancelled")
    .sort((a: any, b: any) => String(a.event_date).localeCompare(String(b.event_date)))
    .slice(0, 8)
    .map((c: any) => `${c.event_date.split("-").reverse().join("/")} — ${c.event_type || "evento"}${nomePorId[c.client_id] ? ` (${nomePorId[c.client_id]})` : ""}`);

  const novosClientesMes = clients.filter((c: any) => c.created_at && c.created_at >= monthStart && c.created_at < nextMonthStart + "T23:59:59").length;
  const visitasProx7 = visits.filter((v: any) => v.visit_date >= today && v.visit_date <= in7 && v.status !== "Cancelada").length;
  const visitasFuturas = visits.filter((v: any) => v.visit_date >= today && v.status !== "Cancelada").length;

  return [
    `RETRATO COMPLETO DO CRM (dados reais — responda métricas/relatórios com base nisto; não invente):`,
    `Hoje: ${today}`,
    ``,
    `FINANCEIRO (mês atual):`,
    `- Recebido no mês: ${brl(recebidoMes)}`,
    `- Despesas no mês: ${brl(despesasMes)} (pagas: ${brl(despesasPagasMes)}, a pagar: ${brl(despesasApagarMes)})`,
    `- Saldo do mês (recebido - despesas): ${brl(recebidoMes - despesasMes)}`,
    `- Total já recebido (todos os tempos): ${brl(recebidoTotal)}`,
    `- A receber (saldo restante de contratos ativos): ${brl(aReceber)}`,
    ``,
    `CONTRATOS: ${contracts.length} no total.`,
    `- Por status -> ${tally(contracts, "status", CONTRACT_STATUS_PT)}`,
    `- Por pagamento -> ${tally(contracts, "payment_status", PAYMENT_STATUS_PT)}`,
    `- Valor somado dos contratos ativos: ${brl(valorContratosAtivos)}`,
    `- Próximos eventos: ${proximos.length ? proximos.join("; ") : "nenhum"}`,
    ``,
    `CLIENTES: ${clients.length} no total.`,
    `- Por origem -> ${tally(clients, "utm_source")}`,
    `- Novos no mês: ${novosClientesMes}`,
    ``,
    `VISITAS:`,
    `- Por status -> ${tally(visits, "status")}`,
    `- Por origem -> ${tally(visits, "lead_source")}`,
    `- Futuras agendadas: ${visitasFuturas} (próximos 7 dias: ${visitasProx7})`,
  ].join("\n");
}

function buildSystemPrompt(userName: string, crmContext: string, today: string): string {
  return `Você é o Assistente IA do CRM do Espaço Lamoniê, casa de festas em Ribeirão das Neves/MG.
Fala com a equipe interna. Sempre em português do Brasil, claro e objetivo.
${userName ? `Falando com: ${userName}.` : ""}
Hoje é ${today}.

${crmContext}

REGRAS:
- Use o retrato acima como verdade. Nunca invente números/dados que não recebeu.
- Para perguntas de métricas, relatórios e contagens (ex.: "quantos contratos", "quanto recebi no mês", "quantas visitas essa semana", "quantos clientes de indicação", "qual o saldo"), responda com PRECISÃO usando os números do retrato acima.
- Conciso (máx ~4 parágrafos). Você lembra da conversa (histórico enviado).

AÇÕES — você PROPÕE, o app executa só após o usuário confirmar. Nunca diga que já executou.
Quando o usuário pedir uma ação, faça um resumo em texto e, NA ÚLTIMA LINHA, inclua UM bloco json (e nada depois dele) no formato:
\`\`\`json
{"action":{"type":"<tipo>","payload":{...},"confirmationText":"Resumo para o usuário confirmar"}}
\`\`\`
Resolva datas relativas (ex.: "hoje" => ${today}).

REGRA DOS CADASTROS: assim que o usuário demonstrar intenção de cadastrar (despesa, cliente, contrato ou visita), SEMPRE retorne o bloco json da ação com os campos que você conseguir extrair da conversa. Deixe AUSENTES (não invente) os campos que você não sabe — NÃO peça os campos faltantes em texto: o aplicativo abre automaticamente um formulário para o usuário completar, editar e confirmar. Nunca invente nem assuma valores (ex.: valor do contrato, % do sinal, endereço): se não vierem, apenas omita do payload. No texto, diga algo curto como "Abri um formulário para você completar/confirmar".

Tipos de ação para EXECUÇÃO:

1) create_expense — cadastrar despesa.
   OBRIGATÓRIOS: description, amount (número), date (YYYY-MM-DD), payment_method (Pix|Dinheiro|Cartão|Transferência|Boleto).
   OPCIONAIS: category (deduza uma curta se não vier), paid (true/false).
   payload: { description, category, amount, date, payment_method, paid }

2) create_client — cadastrar cliente.
   OBRIGATÓRIOS: name, phone, lead_source.
   OPCIONAIS: cpf, address, cep, email.
   payload: { name, phone, cpf, address, cep, email, lead_source }

3) create_contract — gerar contrato e link de assinatura. O cliente costuma mandar: Nome completo, CPF, Endereço, CEP e Data do evento.
   OBRIGATÓRIOS: client.name, event_type, event_date (YYYY-MM-DD), event_time, total_value (número), deposit_percent (número = % do sinal), lead_source.
   event_time DEVE ser um destes: "08:00 às 20:00", "09:00 às 21:00", "10:00 às 22:00", "11:00 às 23:00".
   OPCIONAIS: client.cpf, client.address, client.cep, client.phone, guest_count, rental_type ("Locação (1 dia)" ou "Locação (2 dias)"; se 2 dias, peça também event_date_end).
   ATENÇÃO: o valor total e a porcentagem do sinal NUNCA vêm na mensagem do cliente — omita-os do payload se não souber (o formulário vai pedir). Para o endereço, basta o que o cliente mandar; o formulário busca pelo CEP.
   payload: { client:{ name, cpf, address, cep, phone }, event_type, event_date, event_time, total_value, deposit_percent, guest_count, rental_type, event_date_end, lead_source }

4) create_visit — agendar visita e gerar link de confirmação.
   OBRIGATÓRIOS: client_name, client_phone, visit_date (YYYY-MM-DD), visit_time ("HH:MM"), lead_source.
   OPCIONAIS: event_type_desired, guest_count, interest_event_date.
   payload: { client_name, client_phone, visit_date, visit_time, event_type_desired, guest_count, interest_event_date, lead_source }

ORIGEM DO LEAD (lead_source) é OBRIGATÓRIA em create_client, create_contract e create_visit: SEMPRE pergunte "Qual a origem do lead?" e ofereça as opções: Orgânico, Tráfego Pago, Instagram, Facebook, Google, Indicação, Outro. Se o cliente já existir no sistema (ex.: veio de uma visita), a origem dele é mantida automaticamente — mas pergunte mesmo assim.

SEMPRE inclua o bloco json assim que identificar a intenção de cadastro, mesmo que faltem campos (o aplicativo completa pelo formulário). Só não inclua o bloco se o usuário não estiver pedindo um cadastro.`;
}

interface ParsedAction { type: string; payload?: Record<string, unknown>; confirmationText?: string; status?: string }

function extractAction(text: string): { clean: string; action: ParsedAction | null } {
  const matches = [...text.matchAll(/```json\s*([\s\S]*?)```/gi)];
  if (matches.length === 0) return { clean: text, action: null };
  const last = matches[matches.length - 1];
  try {
    const parsed = JSON.parse(last[1].trim());
    if (parsed?.action && typeof parsed.action.type === "string") {
      const action: ParsedAction = { ...parsed.action, status: "pending_confirmation" };
      const clean = text.replace(last[0], "").trim();
      return { clean: clean || "Posso fazer isso para você. Confirma?", action };
    }
  } catch (_) { /* */ }
  return { clean: text, action: null };
}

// ─────────────────────────── EXECUÇÃO DAS AÇÕES ────────────────────────────
async function executeAction(
  admin: SupabaseClient,
  userId: string,
  action: ParsedAction,
): Promise<{ reply: string; link?: string }> {
  const p = (action.payload || {}) as Record<string, any>;
  const today = todaySaoPaulo();

  // ── DESPESA ──
  if (action.type === "create_expense") {
    const amount = Number(p.amount);
    if (!amount || amount <= 0) return { reply: "Não consegui identificar o valor da despesa. Pode me dizer o valor?" };
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(p.date)) ? p.date : today;
    const paid = p.paid !== false;
    const { error } = await admin.from("expenses").insert({
      user_id: userId,
      description: String(p.description || "Despesa"),
      category: String(p.category || "Outros"),
      amount,
      date,
      payment_method: p.payment_method ? String(p.payment_method) : null,
      paid,
      paid_date: paid ? date : null,
      is_fixed: false,
    });
    if (error) { console.error("expense insert:", error); return { reply: "❌ Não consegui cadastrar a despesa. Tente novamente." }; }
    return { reply: `✅ Despesa cadastrada com sucesso: ${p.description || "Despesa"} — ${brl(amount)} (${p.category || "Outros"}, ${date.split("-").reverse().join("/")}${p.payment_method ? `, ${p.payment_method}` : ""}).` };
  }

  // ── Busca/atualiza ou cria cliente (retorna client_id + nome) ──
  async function upsertClient(opts: { name?: string; cpf?: string; phone?: string; address?: string; cep?: string; leadSource?: string }): Promise<{ id: string; name: string; updated: boolean; source: string }> {
    const cpfDigits = onlyDigits(opts.cpf);
    const phoneDigits = onlyDigits(opts.phone);
    const lead = String(opts.leadSource || "").trim();
    const { data: clients } = await admin.from("clients").select("id, name, cpf, phone, address, address_zip, utm_source").eq("user_id", userId);
    const list = clients || [];
    const match =
      (cpfDigits && list.find((c: any) => onlyDigits(c.cpf) && onlyDigits(c.cpf) === cpfDigits)) ||
      (phoneDigits && list.find((c: any) => onlyDigits(c.phone) === phoneDigits)) ||
      (opts.name && list.find((c: any) => norm(c.name) === norm(opts.name))) ||
      null;

    if (match) {
      const existingSource = String(match.utm_source || "").trim();
      const upd: Record<string, any> = {};
      if (opts.name && opts.name.trim().length > String(match.name || "").trim().length) upd.name = opts.name.trim();
      if (opts.cpf && !onlyDigits(match.cpf)) upd.cpf = String(opts.cpf).trim();
      if (opts.address && !String(match.address || "").trim()) upd.address = String(opts.address).trim();
      if (opts.cep && !String(match.address_zip || "").trim()) upd.address_zip = String(opts.cep).trim();
      // Cliente já existente (ex.: veio de visita): mantém a origem cadastrada.
      // Só preenche a origem se ele ainda não tiver uma.
      if (!existingSource && lead) upd.utm_source = lead;
      if (Object.keys(upd).length) await admin.from("clients").update(upd).eq("id", match.id);
      return { id: match.id, name: upd.name || match.name, updated: Object.keys(upd).length > 0, source: existingSource || lead };
    }

    const { data: created, error } = await admin.from("clients").insert({
      user_id: userId,
      name: (opts.name || "Cliente").trim(),
      cpf: opts.cpf ? String(opts.cpf).trim() : "",
      phone: opts.phone ? String(opts.phone).trim() : "",
      email: "",
      address: opts.address ? String(opts.address).trim() : "",
      address_zip: opts.cep ? String(opts.cep).trim() : "",
      utm_source: lead,
      notes: "Cadastrado pelo Assistente IA",
    }).select("id, name").single();
    if (error || !created) throw new Error("Erro ao salvar o cliente");
    return { id: created.id, name: created.name, updated: false, source: lead };
  }

  async function uniqueSlug(table: "contract_signatures" | "visits", column: string, base: string): Promise<string> {
    let slug = base || `item-${Date.now().toString(36)}`;
    const { data } = await admin.from(table).select("id").eq(column, slug).limit(1);
    if (data && data.length) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    return slug;
  }

  // ── CLIENTE ──
  if (action.type === "create_client") {
    const name = String(p.name || "").trim();
    const phone = String(p.phone || "").trim();
    const leadSource = String(p.lead_source || "").trim();
    if (!name) return { reply: "Qual o nome completo do cliente?" };
    if (!phone) return { reply: "Qual o telefone do cliente?" };
    if (!leadSource) return { reply: "Qual a origem do lead? Escolha uma: Orgânico, Tráfego Pago, Instagram, Facebook, Google, Indicação ou Outro." };
    let info;
    try {
      info = await upsertClient({ name, phone, cpf: p.cpf, address: p.address, cep: p.cep, leadSource });
    } catch (e) { console.error(e); return { reply: "❌ Não consegui cadastrar o cliente. Tente novamente." }; }
    const acao = info.updated ? "Atualizei" : "Cadastrei";
    return { reply: `✅ ${acao} o cliente **${info.name}** (origem: ${info.source || "—"}, tel: ${phone}).` };
  }

  // ── CONTRATO ──
  if (action.type === "create_contract") {
    const client = (p.client || {}) as Record<string, any>;
    const eventType = String(p.event_type || "").trim();
    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(p.event_date)) ? String(p.event_date) : "";
    const eventTime = String(p.event_time || "").trim();
    const totalValue = Number(p.total_value);
    const depositPercent = Number(p.deposit_percent);
    const guestCount = Number(p.guest_count) || 0;
    const rentalType = String(p.rental_type || "Locação (1 dia)");
    const eventDateEnd = /^\d{4}-\d{2}-\d{2}$/.test(String(p.event_date_end)) ? String(p.event_date_end) : null;
    const leadSource = String(p.lead_source || client.lead_source || "").trim();
    if (!client.name) return { reply: "Faltou o nome do cliente para gerar o contrato." };
    if (!eventType) return { reply: "Qual o tipo de evento (ex.: Casamento, Aniversário)?" };
    if (!eventDate) return { reply: "Qual a data do evento (dia/mês/ano)?" };
    if (!eventTime) return { reply: 'Qual o horário do evento? Opções: "08:00 às 20:00", "09:00 às 21:00", "10:00 às 22:00" ou "11:00 às 23:00".' };
    if (!totalValue || totalValue <= 0) return { reply: "Qual o valor total do contrato?" };
    if (!depositPercent || depositPercent <= 0) return { reply: "Qual a porcentagem do sinal? (ex.: 30%)" };
    if (rentalType === "Locação (2 dias)" && !eventDateEnd) return { reply: "Como é locação de 2 dias, qual a data final do evento?" };
    if (!leadSource) return { reply: "Qual a origem do lead? Escolha uma: Orgânico, Tráfego Pago, Instagram, Facebook, Google, Indicação ou Outro." };

    const fullAddress = [client.address, client.cep ? `CEP ${client.cep}` : ""].filter(Boolean).join(" - ");
    let clientInfo;
    try {
      clientInfo = await upsertClient({ name: client.name, cpf: client.cpf, phone: client.phone, address: client.address, cep: client.cep, leadSource });
    } catch (e) { console.error(e); return { reply: "❌ Não consegui salvar o cliente. Tente novamente." }; }

    const depositValue = (totalValue * depositPercent) / 100;
    const { data: contract, error: cErr } = await admin.from("contracts").insert({
      user_id: userId,
      client_id: clientInfo.id,
      event_type: eventType,
      event_date: eventDate,
      event_date_end: eventDateEnd,
      rental_type: rentalType,
      event_time: eventTime,
      guest_count: guestCount,
      total_value: totalValue,
      deposit_percent: depositPercent,
      deposit_value: depositValue,
      remaining_value: totalValue,
      status: "awaiting_signature",
      payment_status: "pending",
      source: "Assistente IA",
      utm_source: clientInfo.source || "",
    }).select("id").single();
    if (cErr || !contract) { console.error("contract insert:", cErr); return { reply: "❌ Não consegui criar o contrato. Tente novamente." }; }

    const slug = await uniqueSlug("contract_signatures", "slug", makeSlug(client.name) || `contrato-${contract.id.slice(0, 6)}`);
    const { error: sErr } = await admin.from("contract_signatures").insert({
      contract_id: contract.id,
      client_name: String(client.name).trim(),
      client_cpf: client.cpf ? String(client.cpf).trim() : null,
      client_phone: client.phone ? String(client.phone).trim() : null,
      client_address: fullAddress,
      event_date: eventDate,
      event_date_end: eventDateEnd,
      event_type: eventType,
      total_value: totalValue,
      deposit_percent: depositPercent,
      rental_type: rentalType,
      user_id: userId,
      slug,
    });
    if (sErr) { console.error("signature insert:", sErr); return { reply: "⚠️ O contrato foi criado, mas não consegui gerar o link de assinatura. Verifique no CRM." }; }

    const link = `${PUBLIC_SITE_URL}/assinar/${slug}`;
    const acao = clientInfo.updated ? "atualizei os dados do cliente" : "cadastrei o cliente";
    return {
      reply: `✅ Contrato gerado! ${acao.charAt(0).toUpperCase() + acao.slice(1)} **${clientInfo.name}** (origem: ${clientInfo.source || "—"}), criei o contrato de ${eventType} para ${eventDate.split("-").reverse().join("/")} no valor de ${brl(totalValue)} (sinal ${depositPercent}%).\n\nEnvie este link de assinatura ao cliente:`,
      link,
    };
  }

  // ── VISITA ──
  if (action.type === "create_visit") {
    const clientName = String(p.client_name || "").trim();
    const clientPhone = String(p.client_phone || "").trim();
    const visitDate = /^\d{4}-\d{2}-\d{2}$/.test(String(p.visit_date)) ? String(p.visit_date) : "";
    const visitTime = String(p.visit_time || "").slice(0, 5);
    const leadSource = String(p.lead_source || "").trim();
    if (!clientName) return { reply: "Qual o nome do cliente para a visita?" };
    if (!visitDate) return { reply: "Para que dia é a visita?" };
    if (!/^\d{2}:\d{2}$/.test(visitTime)) return { reply: "Qual o horário da visita (ex.: 16:00)?" };
    if (!leadSource) return { reply: "Qual a origem do lead? Escolha uma: Orgânico, Tráfego Pago, Instagram, Facebook, Google, Indicação ou Outro." };

    let clientId: string | null = null;
    let effectiveSource = leadSource;
    try {
      const c = await upsertClient({ name: clientName, phone: clientPhone, leadSource });
      clientId = c.id;
      effectiveSource = c.source || leadSource; // cliente já existente puxa a origem dele
    } catch (_) { /* visita pode existir sem client vinculado */ }

    const { data: visit, error: vErr } = await admin.from("visits").insert({
      user_id: userId,
      client_name: clientName,
      client_phone: clientPhone,
      visit_date: visitDate,
      visit_time: `${visitTime}:00`,
      status: "Agendada",
      lead_source: effectiveSource,
      event_type_desired: p.event_type_desired ? String(p.event_type_desired) : "",
      guest_count: Number(p.guest_count) || 0,
      interest_event_date: /^\d{4}-\d{2}-\d{2}$/.test(String(p.interest_event_date)) ? String(p.interest_event_date) : null,
      client_id: clientId,
    }).select("id").single();
    if (vErr || !visit) { console.error("visit insert:", vErr); return { reply: "❌ Não consegui agendar a visita. Tente novamente." }; }

    const slug = await uniqueSlug("visits", "confirmation_slug", makeSlug(clientName) || `visita-${visit.id.slice(0, 6)}`);
    await admin.from("visits").update({ confirmation_slug: slug }).eq("id", visit.id);

    const link = `${PUBLIC_SITE_URL}/visita/${slug}`;
    return {
      reply: `✅ Visita agendada para **${clientName}** (origem: ${effectiveSource}) em ${visitDate.split("-").reverse().join("/")} às ${visitTime}.\n\nEnvie este link de confirmação ao cliente:`,
      link,
    };
  }

  return { reply: "Essa ação ainda não está disponível para execução." };
}

// ───────────────────────────────── HANDLER ─────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Sessão não encontrada. Faça login novamente." }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Não autorizado. Faça login novamente." }, 401);

    const body = await req.json().catch(() => ({}));

    // ── Execução de ação confirmada (Etapa 5) ──
    if (body.confirmAction && typeof body.confirmAction.type === "string") {
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      let result: { reply: string; link?: string };
      try {
        result = await executeAction(admin, user.id, body.confirmAction as ParsedAction);
      } catch (e) {
        console.error("executeAction error:", e);
        result = { reply: "❌ Ocorreu um erro ao executar a ação. Tente novamente." };
      }
      try {
        await admin.from("ai_messages").insert({ user_id: user.id, role: "assistant", content: result.link ? `${result.reply}\n${result.link}` : result.reply });
      } catch (_) { /* */ }
      return json(result);
    }

    // ── Chat normal ──
    if (!OPENAI_API_KEY) return json({ error: "O assistente ainda não foi configurado. Avise o administrador (OPENAI_API_KEY ausente)." }, 503);

    const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
    if (!rawMessage) return json({ error: "Mensagem vazia." }, 400);
    const message = rawMessage.slice(0, MAX_MESSAGE_LEN);
    const today = todaySaoPaulo();

    let history: { role: string; content: string }[] = [];
    try {
      const { data } = await supabase.from("ai_messages").select("role, content").order("created_at", { ascending: false }).limit(HISTORY_LIMIT);
      history = (data || []).reverse()
        .filter((m: { role: string; content: string }) => m.role === "user" || m.role === "assistant")
        .map((m: { role: string; content: string }) => ({ role: m.role, content: String(m.content).slice(0, MAX_MESSAGE_LEN) }));
    } catch (_) { /* */ }

    const crmContext = await buildCrmContext(supabase, today);
    const userName = (user.user_metadata?.full_name as string) || (user.user_metadata?.name as string) || (user.email ? String(user.email).split("@")[0] : "");

    const messages = [
      { role: "system", content: buildSystemPrompt(userName, crmContext, today) },
      ...history,
      { role: "user", content: message },
    ];

    const aiResp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
      body: JSON.stringify({ model: OPENAI_MODEL, messages, temperature: 0.4, max_tokens: 800 }),
    });

    if (!aiResp.ok) {
      const errText = await aiResp.text();
      console.error("OpenAI error:", aiResp.status, errText);
      if (aiResp.status === 429) return json({ error: "Estou recebendo muitos pedidos agora. Tente de novo em alguns instantes. ⏳" }, 429);
      if (aiResp.status === 401 || aiResp.status === 403) return json({ error: "Não consegui me conectar ao serviço de IA (credencial). Avise o administrador." }, 502);
      return json({ error: "Tive um problema para gerar a resposta agora. Tente novamente em instantes." }, 502);
    }

    const data = await aiResp.json();
    const raw: string = data?.choices?.[0]?.message?.content?.trim() || "";
    if (!raw) return json({ error: "Não consegui formular uma resposta. Pode reformular a pergunta?" }, 502);

    const { clean: reply, action } = extractAction(raw);
    try {
      await supabase.from("ai_messages").insert([
        { user_id: user.id, role: "user", content: message },
        { user_id: user.id, role: "assistant", content: reply, action: action ?? null },
      ]);
    } catch (e) { console.error("persist ai_messages:", e); }

    return json({ reply, action });
  } catch (e) {
    console.error("crm-ai-assistant error:", e);
    return json({ error: "Ocorreu um erro inesperado no assistente. Tente novamente." }, 500);
  }
});
