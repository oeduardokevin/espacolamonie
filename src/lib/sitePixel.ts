/**
 * Meta Pixel do SITE PÚBLICO (visitante não logado).
 *
 * Diferente de `@/lib/metaPixel`, que é o rastreamento do CRM e exige uma
 * sessão autenticada. Aqui não há login: o código base do Pixel já está no
 * index.html, então só disparamos os eventos padrão.
 *
 * Mapa do funil (um evento = um significado, sem ambiguidade):
 *
 *   PageView           → abriu qualquer página        (index.html + App.tsx)
 *   ViewContent        → viu o valor da data          <- evento de otimização
 *   InitiateCheckout   → clicou em reservar           <- conversão principal
 *   Schedule           → agendou visita
 *   SubmitApplication  → reserva concluída (contrato gerado)
 *   CompleteRegistration → contrato assinado
 *   Purchase           → sinal pago
 *
 * Valor enviado = VALOR DO SINAL, conforme a configuração do CRM
 * (meta_pixel_settings.value_source = "deposit").
 */

import { getStoredUtm } from "@/lib/utmTracker";

export type SiteMetaEvent =
  | "ViewContent"
  | "InitiateCheckout"
  | "Schedule"
  | "SubmitApplication";

/** Id único do evento, usado para deduplicar Pixel x Conversions API. */
export function novoEventId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch { /* noop */ }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function cookie(nome: string): string | undefined {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${nome}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : undefined;
  } catch { return undefined; }
}

/**
 * Cookies de correspondência do Meta.
 *
 * `_fbp` é criado pelo próprio Pixel. `_fbc` só é criado quando a pessoa
 * chega com `fbclid` na URL — se o Pixel ainda não tiver gravado, montamos
 * no formato oficial `fb.1.<timestamp>.<fbclid>` a partir do fbclid salvo.
 */
export function matchCookies(): { fbp?: string; fbc?: string } {
  const fbp = cookie("_fbp");
  let fbc = cookie("_fbc");
  if (!fbc) {
    try {
      const url = new URLSearchParams(window.location.search).get("fbclid");
      const salvo = url || getStoredUtm().fbclid;
      if (salvo) fbc = `fb.1.${Date.now()}.${salvo}`;
    } catch { /* noop */ }
  }
  return { fbp: fbp || undefined, fbc: fbc || undefined };
}

/**
 * Dispara um evento padrão no Pixel do navegador.
 *
 * Devolve o eventId para que o mesmo evento possa ser reenviado pela
 * Conversions API sem contar duas vezes.
 */
export function pixel(
  event: SiteMetaEvent,
  dados?: Record<string, unknown>,
  eventId: string = novoEventId(),
): string {
  try {
    const fbq = (window as any).fbq;
    if (typeof fbq !== "function") return eventId;
    fbq("track", event, dados ?? {}, { eventID: eventId });
  } catch { /* nunca travar a interface */ }
  return eventId;
}

/** Conteúdo padrão do evento: identifica a data/modalidade sem dado pessoal. */
export function conteudoDaData(args: {
  eventType: string;
  date: string;
  guests?: number | null;
  deposit?: number | null;
}): Record<string, unknown> {
  const { eventType, date, guests, deposit } = args;
  // Sem content_type/content_ids de propósito: eles só fazem sentido com um
  // catálogo de produtos cadastrado no Meta. Sem catálogo, o Events Manager
  // acusa "identificações de conteúdo sem correspondência".
  const out: Record<string, unknown> = {
    content_name: `${eventType} · ${date}`,
    content_category: eventType,
  };
  if (guests) out.num_items = guests;
  if (deposit != null) { out.value = deposit; out.currency = "BRL"; }
  return out;
}
