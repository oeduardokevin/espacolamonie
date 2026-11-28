/**
 * Precificação do Espaço Lamoniê.
 *
 * Regras (confirmadas pelo dono):
 *  - Segunda a quinta: ESCALONADO por convidados — 40p R$380, 50p R$450, 60p R$520.
 *  - Sexta / sábado / domingo / feriado / casamento: FIXO por modalidade e ano.
 *  - 2027 reajusta só sexta, fim de semana, feriado e casamento (a semana continua igual).
 *  - Feriado é tratado como fim de semana.
 *  - Promoção: segunda a sexta (fora de feriado) a R$ 530, até 100 pessoas,
 *    para eventos até 28/02/2027 (ver WEEKDAY_PROMO_END).
 *  - Promoção de lançamento (tráfego pago, nov/2026): segunda a sexta a R$ 449
 *    para até 60 pessoas, para eventos até 01/01/2027 (WEEKDAY_PROMO_SMALL_*).
 *    Nessas datas a pessoa escolhe: R$ 449 até 60 ou R$ 530 até 100.
 *  - Casamento / recepção de casamento de segunda a sexta (fora de feriado):
 *    R$ 850 para até 100 pessoas, valor permanente (WEEKDAY_WEDDING_PRICE),
 *    com ou sem promoção. A Black Friday só vale para os demais eventos.
 *  - Black Friday de fim de semana: reservando até 31/12/2026, sábado, domingo
 *    e feriado de 2027 saem por R$ 950 em vez de R$ 1.150 (casamento não entra).
 *  - O valor não muda pela quantidade (exceto a faixa de seg–qui), respeitado o limite.
 */

export type EventTypeName = string;

export type Modality = "weekday" | "weekday_promo" | "wedding_weekday" | "friday" | "weekend" | "wedding_weekend" | "reveillon" | "natal";

const WEDDING_TYPES = new Set(["Casamento", "Recepção de casamento"]);

/** Faixas escalonadas de segunda a quinta (mesmo valor em 2026 e 2027). */
const WEEKDAY_TIERS: { maxGuests: number; price: number; depositPercent: number }[] = [
  { maxGuests: 40, price: 380, depositPercent: 100 },
  { maxGuests: 50, price: 450, depositPercent: 100 },
  { maxGuests: 60, price: 520, depositPercent: 50 },
];

/** Sinal padrão (sexta, fim de semana, feriado e casamento). */
const DEFAULT_DEPOSIT_PERCENT = 50;

/** Valores fixos por ano. Ano >= 2027 usa a tabela de 2027. */
const FIXED_PRICES: Record<2026 | 2027, Record<"friday" | "weekend" | "wedding_weekend", number>> = {
  2026: { friday: 550, weekend: 950, wedding_weekend: 1150 },
  2027: { friday: 790, weekend: 1150, wedding_weekend: 1450 },
};

/**
 * Pacote de Réveillon: 31/12 + 01/01 juntos, numa única reserva.
 *
 * Valor fixo, sem escalonamento por convidados e sem distinção por dia da
 * semana — não muda com o ano, pois não foi combinado nenhum reajuste para
 * esta data específica.
 */
export const REVEILLON_PRICE = 2500;
export const REVEILLON_CAP = 120;

/** 31 de dezembro, em qualquer ano. */
export function isReveillonDate(dateISO: string): boolean {
  return dateISO.slice(5) === "12-31";
}

/**
 * Pacote de Natal: 24/12 + 25/12 juntos, numa única reserva — mesmo
 * formato do pacote de Réveillon (valor fixo, não muda com o ano).
 */
export const NATAL_PRICE = 2500;
export const NATAL_CAP = 120;

/** 24 de dezembro (início do pacote de Natal), em qualquer ano. */
export function isNatalDate(dateISO: string): boolean {
  return dateISO.slice(5) === "12-24";
}

/**
 * Promoção de segunda a sexta (fora de feriado): valor fixo de R$ 530 para
 * até 100 pessoas, para eventos até o fim de fevereiro de 2027. Vale pela
 * DATA DO EVENTO, como o resto da tabela. Depois do último dia, segunda a
 * quinta voltam a ficar fechadas no site e a sexta volta ao valor normal —
 * sem precisar mexer em nada.
 */
export const WEEKDAY_PROMO_PRICE = 530;
export const WEEKDAY_PROMO_CAP = 100;
export const WEEKDAY_PROMO_END = "2027-02-28";

/**
 * Promoção de lançamento: dentro da promoção de seg–sex, eventos até
 * 01/01/2027 com até 60 pessoas saem por R$ 449. Vale pela DATA DO EVENTO.
 * Grupos de 61 a 100 pessoas continuam na faixa de R$ 530.
 */
export const WEEKDAY_PROMO_SMALL_PRICE = 449;
export const WEEKDAY_PROMO_SMALL_CAP = 60;
export const WEEKDAY_PROMO_SMALL_END = "2027-01-01";

/** Casamento ou recepção de casamento de segunda a sexta (fora de feriado): valor fixo permanente. */
export const WEEKDAY_WEDDING_PRICE = 850;
export const WEEKDAY_WEDDING_CAP = 100;

/**
 * Black Friday de fim de semana: sábado, domingo e feriado de 2027 por R$ 950
 * (em vez de R$ 1.150) para quem RESERVAR até 31/12/2026. Aqui a regra vale
 * pela DATA DA RESERVA (hoje), não pela data do evento. Casamento fica de fora
 * (continua R$ 1.450), assim como os pacotes de Natal e Réveillon.
 * Em 01/01/2027 o valor volta a R$ 1.150 sozinho.
 */
export const WEEKEND_BF_PRICE = 950;
export const WEEKEND_BF_BOOK_UNTIL = "2026-12-31";
export const WEEKEND_BF_EVENT_YEAR = 2027;

/** Data de hoje (fuso do aparelho) em ISO. */
export function todayLocalISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A Black Friday de fim de semana ainda está valendo para quem reserva hoje? */
export function isWeekendBlackFridayActive(todayISO: string = todayLocalISO()): boolean {
  return todayISO <= WEEKEND_BF_BOOK_UNTIL;
}

/** A data (evento em geral, não casamento) sai pela Black Friday de fim de semana? */
export function isWeekendBlackFriday(dateISO: string, eventType: EventTypeName = "", todayISO: string = todayLocalISO()): boolean {
  return isWeekendBlackFridayActive(todayISO)
    && Number(dateISO.slice(0, 4)) === WEEKEND_BF_EVENT_YEAR
    && getModality(dateISO, eventType) === "weekend";
}

/** A data do evento tem a faixa de R$ 449 (até 60 pessoas)? */
export function hasSmallPromo(dateISO: string): boolean {
  return getModality(dateISO, "") === "weekday_promo" && dateISO <= WEEKDAY_PROMO_SMALL_END;
}

/** A promoção ainda vale para alguma data a partir de hoje? */
export function isWeekdayPromoActive(todayISO: string): boolean {
  return todayISO <= WEEKDAY_PROMO_END;
}

export const GUEST_CAP: Record<Modality, number> = {
  weekday: 60,
  weekday_promo: WEEKDAY_PROMO_CAP,
  wedding_weekday: WEEKDAY_WEDDING_CAP,
  friday: 100,
  weekend: 120,
  wedding_weekend: 130,
  reveillon: REVEILLON_CAP,
  natal: NATAL_CAP,
};

/**
 * Faixas de convidados oferecidas como botão, em todas as modalidades.
 *
 * Sempre três opções, terminando no teto real da data — o mesmo formato do
 * day use de seg–qui, para o site inteiro se comportar igual.
 *
 * Atenção à diferença de significado: de segunda a quinta a faixa define o
 * preço (380/450/520). De sexta a domingo o valor é fixo e a faixa é só a
 * forma rápida de informar o tamanho do evento.
 */
const GUEST_TIERS: Record<Modality, readonly number[]> = {
  weekday: [40, 50, 60],
  weekday_promo: [50, 80, 100],
  wedding_weekday: [60, 80, 100],
  friday: [50, 80, 100],
  weekend: [60, 90, 120],
  wedding_weekend: [70, 100, 130],
  reveillon: [120],
  natal: [120],
};

export function guestTiers(modality: Modality): readonly number[] {
  return GUEST_TIERS[modality];
}

/** Explicação do limite, em uma frase, por modalidade. */
export function capNote(modality: Modality): string {
  switch (modality) {
    case "weekday":
      return "Segunda a quinta o valor é por faixa: até 40, 50 ou 60 pessoas.";
    case "weekday_promo":
      return "Black Friday de segunda a sexta: R$ 449 até 60 pessoas (eventos até 01/01/2027) ou R$ 530 até 100 pessoas (até 28/02/2027).";
    case "wedding_weekday":
      return "Casamento de segunda a sexta: até 100 pessoas, valor fixo de R$ 850.";
    case "friday":
      return "Sexta-feira: até 100 pessoas, para qualquer tipo de evento. O valor é o mesmo dentro do limite.";
    case "weekend":
      return "Sábado, domingo e feriado: até 120 pessoas. O valor é o mesmo dentro do limite.";
    case "wedding_weekend":
      return "Casamento em fim de semana ou feriado: até 130 pessoas. O valor é o mesmo dentro do limite.";
    case "reveillon":
      return "Pacote de Réveillon: 31 de dezembro e 1º de janeiro juntos, em uma única reserva. Até 120 pessoas, valor fixo.";
    case "natal":
      return "Pacote de Natal: 24 e 25 de dezembro juntos, em uma única reserva. Até 120 pessoas, valor fixo.";
  }
}

export const MODALITY_LABEL: Record<Modality, string> = {
  weekday: "Segunda a quinta-feira",
  weekday_promo: "Black Friday · segunda a sexta",
  wedding_weekday: "Casamento · segunda a sexta",
  friday: "Sexta-feira",
  weekend: "Sábado, domingo ou feriado",
  wedding_weekend: "Casamento (fim de semana)",
  reveillon: "Réveillon (31 e 01 juntos)",
  natal: "Natal (24 e 25 juntos)",
};

// ---------------------------------------------------------------- feriados
/** Domingo de Páscoa (algoritmo de Gauss/Meeus) para calcular os móveis. */
function easter(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}
function iso(d: Date): string { return d.toISOString().slice(0, 10); }
function addDays(d: Date, n: number): Date { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }

/** Feriados nacionais do Brasil (fixos + móveis) para um ano. */
export function brazilHolidays(year: number): Set<string> {
  const fixed = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
  const s = new Set<string>(fixed.map((md) => `${year}-${md}`));
  const e = easter(year);
  s.add(iso(addDays(e, -2)));  // Sexta-feira Santa
  s.add(iso(addDays(e, -47))); // Carnaval (terça)
  s.add(iso(addDays(e, -48))); // Carnaval (segunda)
  s.add(iso(addDays(e, 60)));  // Corpus Christi
  return s;
}

const _holidayCache = new Map<number, Set<string>>();
export function isHoliday(dateISO: string): boolean {
  const year = Number(dateISO.slice(0, 4));
  if (!_holidayCache.has(year)) _holidayCache.set(year, brazilHolidays(year));
  return _holidayCache.get(year)!.has(dateISO);
}

// ---------------------------------------------------------------- núcleo
export function isWedding(eventType: EventTypeName): boolean {
  return WEDDING_TYPES.has(eventType);
}

/** Dia da semana a partir do ISO, sem escorregar de fuso. */
function dowOf(dateISO: string): number {
  const [y, m, d] = dateISO.split("-").map(Number);
  return new Date(y, m - 1, d).getDay(); // 0=domingo … 6=sábado
}

export function getModality(dateISO: string, eventType: EventTypeName): Modality {
  if (isReveillonDate(dateISO)) return "reveillon";
  if (isNatalDate(dateISO)) return "natal";
  const dow = dowOf(dateISO);
  const holiday = isHoliday(dateISO);
  const weekendLike = holiday || dow === 0 || dow === 6;
  if (weekendLike) return isWedding(eventType) ? "wedding_weekend" : "weekend";
  if (isWedding(eventType)) return "wedding_weekday"; // seg–sex: R$ 850 fixo, sempre
  if (dateISO <= WEEKDAY_PROMO_END) return "weekday_promo"; // seg–sex
  if (dow === 5) return "friday";
  return "weekday"; // seg–qui
}

/**
 * Eventos de segunda a quinta (fora de feriado) no site.
 * Desligado em nov/2026: o site só aceita sexta, sábado, domingo, feriados e
 * os pacotes de Natal/Réveillon. Para reabrir, troque para true (e a mesma
 * chave em supabase/functions/public-reserve/index.ts).
 */
export const WEEKDAY_EVENTS_ENABLED = false;

/** A data pode ser reservada pelo site? (independe de estar ocupada) */
export function isBookableDate(dateISO: string): boolean {
  return WEEKDAY_EVENTS_ENABLED || getModality(dateISO, "") !== "weekday";
}

export function priceYear(dateISO: string): 2026 | 2027 {
  return Number(dateISO.slice(0, 4)) >= 2027 ? 2027 : 2026;
}

export interface Quote {
  modality: Modality;
  modalityLabel: string;
  cap: number;
  year: 2026 | 2027;
  price: number | null;      // null = quantidade acima do limite
  deposit: number | null;    // valor do sinal
  depositPercent: number;    // % do sinal (day use 40p/50p = 100%; demais = 50%)
  remaining: number | null;
  overCap: boolean;
  tierLabel?: string;        // ex.: "até 50 pessoas" (seg–qui)
  regularPrice?: number;     // valor cheio, quando a data está em promoção (para mostrar "de R$ X")
}

/** Cotação para uma data + tipo de evento + nº de convidados. */
export function computeQuote(dateISO: string, eventType: EventTypeName, guests: number): Quote {
  const modality = getModality(dateISO, eventType);
  let cap = GUEST_CAP[modality];
  const year = priceYear(dateISO);
  const g = Math.max(1, Math.floor(guests || 0));
  const overCap = g > cap;

  let price: number | null = null;
  let tierLabel: string | undefined;
  let depositPercent = DEFAULT_DEPOSIT_PERCENT;
  let regularPrice: number | undefined;
  let modalityLabel = MODALITY_LABEL[modality];

  if (!overCap) {
    if (modality === "weekday") {
      const tier = WEEKDAY_TIERS.find((t) => g <= t.maxGuests) ?? null;
      if (tier) { price = tier.price; tierLabel = `até ${tier.maxGuests} pessoas`; depositPercent = tier.depositPercent; }
    } else if (modality === "weekday_promo") {
      if (dateISO <= WEEKDAY_PROMO_SMALL_END && g <= WEEKDAY_PROMO_SMALL_CAP) {
        price = WEEKDAY_PROMO_SMALL_PRICE;
        tierLabel = `até ${WEEKDAY_PROMO_SMALL_CAP} pessoas`;
        cap = WEEKDAY_PROMO_SMALL_CAP; // limite que vale para este valor
      } else {
        price = WEEKDAY_PROMO_PRICE;
        tierLabel = `até ${cap} pessoas`;
      }
    } else if (modality === "wedding_weekday") {
      price = WEEKDAY_WEDDING_PRICE;
      tierLabel = `até ${cap} pessoas`;
    } else if (modality === "reveillon") {
      price = REVEILLON_PRICE;
      tierLabel = `até ${cap} pessoas`;
    } else if (modality === "natal") {
      price = NATAL_PRICE;
      tierLabel = `até ${cap} pessoas`;
    } else if (modality === "weekend" && isWeekendBlackFriday(dateISO, eventType)) {
      price = WEEKEND_BF_PRICE;
      regularPrice = FIXED_PRICES[year].weekend;
      modalityLabel = "Black Friday · sábado, domingo ou feriado";
      tierLabel = `até ${cap} pessoas`;
    } else {
      price = FIXED_PRICES[year][modality];
      tierLabel = `até ${cap} pessoas`;
    }
  }

  const deposit = price != null ? Math.round(price * depositPercent) / 100 : null;
  const remaining = price != null && deposit != null ? price - deposit : null;

  return { modality, modalityLabel, cap, year, price, deposit, depositPercent, remaining, overCap, tierLabel, regularPrice };
}

/**
 * Reajuste anunciado da tabela, para a tela de valores.
 *
 * ATENÇÃO à regra real do sistema: o preço vem da DATA DO EVENTO, não da data
 * da assinatura. Uma data de 2027 já sai pela tabela de 2027 mesmo fechando
 * hoje — então NÃO existe "fecha em 2026 e mantém o valor de 2026 para 2027".
 * A urgência legítima é outra: datas de 2026 ainda estão na tabela antiga.
 *
 * Por isso esta função só devolve algo quando a data é de 2026 e a modalidade
 * de fato reajusta (segunda a quinta não muda de ano).
 */
export interface PriceOutlook { current: number; next: number; increasePct: number }

export function priceOutlook(dateISO: string, eventType: EventTypeName): PriceOutlook | null {
  const modality = getModality(dateISO, eventType);
  if (modality === "weekday" || modality === "weekday_promo" || modality === "wedding_weekday" || modality === "reveillon" || modality === "natal") return null;
  if (priceYear(dateISO) !== 2026) return null;
  // Durante a Black Friday o fim de semana de 2027 sai pelo mesmo valor de 2026.
  if (modality === "weekend" && isWeekendBlackFridayActive()) return null;
  const current = FIXED_PRICES[2026][modality];
  const next = FIXED_PRICES[2027][modality];
  if (next <= current) return null;
  return { current, next, increasePct: Math.round(((next - current) / current) * 100) };
}

/** Opções de faixa de convidados oferecidas no seletor, por modalidade. */
export function guestOptions(modality: Modality): number[] {
  return [...GUEST_TIERS[modality]];
}

export const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
