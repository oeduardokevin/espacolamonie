/** Dados institucionais do Espaço Lamoniê usados no fluxo público. */

/**
 * Números de contato.
 *  - WHATSAPP: atendimento oficial. É o único que aparece para o público.
 *  - WHATSAPP_ADMIN: administrativo/interno. Não usar em página pública.
 * Sempre importe daqui — número fixo espalhado pelo código já fez lead cair
 * na caixa errada.
 */
export const WHATSAPP = "5531996703686";
export const WHATSAPP_ADMIN = "5531997111502";

/** Formata o número oficial para exibição: (31) 99670-3686 */
export const WHATSAPP_DISPLAY = "(31) 99670-3686";

/** Monta o link do WhatsApp com a mensagem já escrita para o cliente. */
export function waLink(message: string, phone: string = WHATSAPP): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export const VENUE = {
  name: "Espaço Lamoniê",
  whatsapp: WHATSAPP,
  address: "Rua Cascadura, 380, Botafogo (Justinópolis), Ribeirão das Neves – MG",
  lat: -19.7925565,
  lng: -44.0099977,
  hours: "12 horas diurnas",
};

/** Tipos de evento — os mesmos do CRM (aba Contratos). */
export const EVENT_TYPES = [
  "Aniversário 15 anos",
  "Aniversário Adulto",
  "Aniversário Infantil",
  "Casamento",
  "Chá de bebê",
  "Chá de fraldas",
  "Chá de panela",
  "Chá de revelação",
  "Confraternização",
  "Evento Corporativo",
  "Recepção de casamento",
] as const;

/** O que está incluso no espaço. */
export const INCLUDES: string[] = [
  "Wi-Fi gratuito",
  "8 mesas redondas de madeira (cadeiras não inclusas)",
  "5 jogos de mesas de plástico completos (para 20 pessoas)",
  "Churrasqueira com grelha",
  "Piscina",
  "Fogão industrial de 4 bocas (alta pressão) — taxa de gás de R$40 por uso",
  "Bebedouro",
  "Som ambiente via Bluetooth",
  "2 mesas de banquete",
  "Geladeira freezer",
  "Caixa grande de isopor",
  "Totó (pebolim)",
  "150m² de área coberta",
  "370m² de área verde gramada",
  "1 banheiro feminino e 1 banheiro masculino",
];

export const NO_DORMITORY_NOTE =
  "Uso por 12 horas diurnas. Não possuímos dormitórios.";

/** Horários de uso do espaço (12h). value = formato do contrato; label = exibição. */
export const EVENT_TIMES: { value: string; label: string }[] = [
  { value: "08:00 às 20:00", label: "08h às 20h" },
  { value: "09:00 às 21:00", label: "09h às 21h" },
  { value: "10:00 às 22:00", label: "10h às 22h" },
  { value: "11:00 às 23:00", label: "11h às 23h" },
];

/** Aviso de finalidade do espaço (versão mais acolhedora). */
export const PURPOSE_NOTE =
  "O Espaço Lamoniê é dedicado a celebrações especiais — aniversários, casamentos, chás e confraternizações em família. Para preservar esse ambiente acolhedor, não realizamos encontros voltados apenas a consumo de bebidas (resenhas). Queremos que cada evento seja um momento inesquecível. 💚";


/**
 * Regras de visita ao espaço. A fonte da verdade é
 * `booking_schedule_settings` no banco — estes valores são o texto exibido e o
 * fallback quando a consulta falha. Se mudar a agenda lá, ajuste aqui também.
 */
export const VISIT_RULES = {
  weekday: 3,                    // 0=domingo … 3=quarta-feira
  weekdayLabel: "quarta-feira",
  weekdayLabelPlural: "quartas-feiras",
  startHour: 10,
  endHour: 21,
  hoursLabel: "das 10h às 21h",
};

/** Número de eventos já realizados. Atualize conforme a agenda cresce. */
export const EVENTS_HELD = 100;


/**
 * Os itens que efetivamente vendem o espaço, mostrados na tela de valores.
 *
 * A lista completa (INCLUDES) tem 15 itens e todos com o mesmo peso visual —
 * "Wi-Fi gratuito" ao lado de "Piscina". Isso vira parede de texto no momento
 * exato em que a pessoa decide se o valor faz sentido. Aqui ficam os seis que
 * respondem "vale a pena?" em dois segundos; o resto vive no modal.
 *
 * `icon` referencia um ícone do lucide-react, resolvido no componente.
 */
export const INCLUDES_HIGHLIGHTS: { icon: string; label: string }[] = [
  { icon: "waves", label: "Piscina" },
  { icon: "flame", label: "Churrasqueira" },
  { icon: "trees", label: "370m² gramados" },
  { icon: "home", label: "150m² cobertos" },
  { icon: "chef", label: "Cozinha equipada" },
  { icon: "music", label: "Som Bluetooth" },
];

/**
 * Taxa do gás do fogão industrial (cobrada só de quem vai usar o fogão).
 * A cliente pode incluir já na reserva; a dona pode incluir ou tirar no CRM.
 * Fica somada ao valor total do contrato e registrada em contracts.gas_fee.
 */
export const GAS_FEE = 40;

/** Faixa de preço exibida na abertura do site, antes de escolher a data. */
export const PRICE_TEASER = {
  weekdayFrom: 380,
  fridayFrom: 550,
  weekdayPromoFrom: 449, // promoção seg–sex: R$449 até 60p (eventos até 01/01/2027); R$530 até 100p até 28/02/2027
  weekendFrom: 950,
  note: "tudo incluso, 12h de uso",
};
