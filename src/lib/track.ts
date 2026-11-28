import { supabase } from "@/integrations/supabase/client";
import { getStoredUtm } from "@/lib/utmTracker";

/**
 * Rastreamento do funil do site público.
 *
 * Grava eventos anônimos (sem dados pessoais) em `site_events`.
 *
 * Duas correções importantes em relação à versão anterior:
 *
 *  1. A atribuição vinha de `location.search`, que só existe na primeira
 *     página — bastava a pessoa avançar uma etapa para a origem sumir. Agora
 *     vem do `utmTracker`, que persiste campanha, conteúdo e fbclid.
 *
 *  2. Os eventos eram deduplicados na gravação, então voltar à agenda quatro
 *     vezes contava como uma. Isso apagava justamente o sinal de hesitação.
 *     Agora gravamos tudo bruto e a deduplicação acontece na leitura, na aba
 *     de Métricas — o funil continua contando sessões únicas.
 */

export type FunnelEvent =
  | "site_open"              // abriu o site
  | "teaser_price_view"      // viu a faixa de preço na abertura
  | "space_view"             // conheceu o espaço (fotos, incluso, prova) antes do preço
  | "space_cta"              // saiu da abertura (espaço) para a agenda (meta.origem)
  | "quote_view"             // viu os valores
  | "choose_view"            // chegou na escolha (visita / reservar / fotos)
  | "photos_view"            // abriu as fotos
  | "includes_open"          // abriu a lista completa do que está incluso
  | "tour360_open"           // abriu o tour virtual
  | "tour360_complete"       // percorreu o tour até o fim
  | "tour360_reserve"        // foi reservar direto do tour
  | "instagram_post_click"   // abriu um post de evento real
  | "instagram_profile_click"// foi para o perfil do Instagram
  | "google_reviews_click"   // abriu as avaliações no Google Maps
  | "scarcity_alert"         // viu um mês com poucas datas livres
  | "radar_view"             // viu o radar de datas livres na abertura
  | "radar_date_click"       // escolheu uma data direto pelo radar
  | "radar_month_click"      // tocou num mês do termômetro de ocupação
  | "gas_toggle"             // incluiu/tirou o gás na tela de valores (meta.on)
  | "guests_custom_open"     // abriu o campo livre de convidados
  | "over_cap_hit"           // informou grupo acima do teto
  | "over_cap_click"         // (desativado) pedia orçamento sob medida
  | "visit_click"            // clicou em agendar visita
  | "visit_fallback_click"   // pediu outra data de visita
  | "reserve_click"          // clicou em reservar
  | "whatsapp_click"         // clicou no WhatsApp de dúvida
  | "lead_capture"           // deixou nome e telefone
  | "reserve_step_dados"     // abriu a reserva (seus dados)
  | "reserve_step_local"     // passou para horário e endereço
  | "form_field"             // começou a preencher um campo (meta.field)
  | "form_error"             // errou a validação de um campo (meta.field)
  | "reserve_submit"         // concluiu a reserva (contrato gerado)
  | "visit_book";            // confirmou a visita

/** Identificador anônimo da sessão, estável enquanto a aba estiver aberta. */
export function sessionId(): string {
  try {
    let s = sessionStorage.getItem("lamonie:sid");
    if (!s) {
      s = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem("lamonie:sid", s);
    }
    return s;
  } catch {
    return "anon";
  }
}

/** Eventos que não fazem sentido repetir (uma vez por sessão já basta). */
const UMA_VEZ = new Set<FunnelEvent>(["site_open", "teaser_price_view"]);
const jaEnviados = new Set<string>();

export function track(event: FunnelEvent, meta?: Record<string, unknown>) {
  try {
    if (UMA_VEZ.has(event)) {
      if (jaEnviados.has(event)) return;
      jaEnviados.add(event);
    }

    const utm = getStoredUtm();
    let referrer: string | null = null;
    try {
      referrer = document.referrer ? new URL(document.referrer).hostname : null;
    } catch { /* noop */ }

    // fire-and-forget: nunca trava a interface
    void supabase.from("site_events" as any).insert({
      session_id: sessionId(),
      event_type: event,
      path: typeof window !== "undefined" ? window.location.pathname : null,
      utm_source: utm.utm_source || null,
      utm_medium: utm.utm_medium || null,
      utm_campaign: utm.utm_campaign || null,
      utm_content: utm.utm_content || null,
      utm_term: utm.utm_term || null,
      fbclid: utm.fbclid || null,
      referrer,
      meta: meta ?? null,
    } as any).then(() => {}, () => {});
  } catch { /* silencioso */ }
}

/**
 * Marca que a pessoa começou a preencher um campo do formulário de reserva.
 *
 * Sabíamos que a maioria desiste, mas não em qual campo. Um evento por campo
 * iniciado transforma "78% desistem" em "78% desistem no CPF".
 */
const camposIniciados = new Set<string>();
export function trackField(field: string) {
  if (camposIniciados.has(field)) return;
  camposIniciados.add(field);
  track("form_field", { field });
}

/** Erro de validação em um campo — mostra onde as pessoas travam. */
export function trackFieldError(field: string) {
  track("form_error", { field });
}
