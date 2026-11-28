/**
 * Tráfego pago x orgânico.
 *
 * O `fbclid` sozinho NÃO prova anúncio: o Instagram e o Facebook colocam
 * fbclid em qualquer link clicado dentro do app (bio, stories, direct).
 * Por isso só contamos como pago quando o link do anúncio traz os
 * parâmetros de URL configurados no Gerenciador de Anúncios:
 *
 *   utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}
 *   &utm_content={{ad.name}}&campaign_id={{campaign.id}}
 *   &adset_id={{adset.id}}&ad_id={{ad.id}}
 *
 * Qualquer um destes sinais basta: id de anúncio/campanha do Meta ou um
 * utm_medium de mídia paga.
 */

const PAID_MEDIUMS = new Set([
  "paid", "pago", "cpc", "ppc", "cpm", "paid_social", "paidsocial", "paid-social",
  "ads", "ad", "anuncio", "anúncio", "trafego", "tráfego", "trafego_pago", "trafego-pago",
]);

export interface AttributionLike {
  utmMedium?: string | null;
  utmSource?: string | null;
  metaAdId?: string | null;
  metaCampaignId?: string | null;
  metaAdsetId?: string | null;
}

export function isPaidTraffic(a: AttributionLike): boolean {
  if ((a.metaAdId || "").trim() || (a.metaCampaignId || "").trim() || (a.metaAdsetId || "").trim()) return true;
  const medium = (a.utmMedium || "").trim().toLowerCase();
  return PAID_MEDIUMS.has(medium);
}

/** Parâmetros de URL para colar no campo "Parâmetros de URL" do anúncio no Meta. */
export const META_AD_URL_PARAMS =
  "utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}";
