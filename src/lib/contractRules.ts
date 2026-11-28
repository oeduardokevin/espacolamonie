export type ContractRuleIconKey =
  | "users"
  | "clock"
  | "sparkles"
  | "volume"
  | "car"
  | "paw"
  | "cigarette"
  | "palette"
  | "calendar";

export interface ContractRule {
  icon: ContractRuleIconKey;
  title: string;
  description: string;
  active: boolean;
}

const SOUND_RULE_DESCRIPTION = "É proibido o uso de caixas de som externas no espaço. O Espaço Lamoniê possui som ambiente em todo o espaço para utilização, devendo sempre respeitar os limites de ruído. É proibida a contratação de banda, exceto apresentações em formato solo ou dueto.";
const LEGACY_SOUND_RULE_DESCRIPTION = "O volume deve ser mantido em nível moderado. É obrigatório respeitar a vizinhança e os horários legais da cidade.";

// Política de troca de data / remarcação (regra do espaço). Título usado como
// identificador estável para garantir que a regra sempre exista no contrato.
export const CHANGE_DATE_RULE_TITLE = "Troca de data e remarcação";
export const CHANGE_DATE_RULE_DESCRIPTION = "O cancelamento ou a alteração de data deve ser solicitado com antecedência mínima de 3 (três) meses da data do evento. Solicitações feitas com prazo inferior a 3 meses não darão direito à devolução do sinal nem à remarcação. O valor pago a título de sinal/reserva não é reembolsável em caso de desistência ou cancelamento por parte do contratante. A remarcação, quando cabível, fica sujeita à disponibilidade da agenda e deverá respeitar os prazos, valores e condições vigentes.";

const CHANGE_DATE_RULE: ContractRule = {
  icon: "calendar",
  title: CHANGE_DATE_RULE_TITLE,
  description: CHANGE_DATE_RULE_DESCRIPTION,
  active: true,
};

export const DEFAULT_CONTRACT_RULES: ContractRule[] = [
  {
    icon: "users",
    title: "Capacidade do evento",
    description: "Cada evento possui uma quantidade de pessoas definida no contrato. Esse limite deve ser respeitado por segurança, conforto e organização do espaço.",
    active: true,
  },
  {
    icon: "clock",
    title: "Horários",
    description: "Todos os eventos são de uso por 12 horas diurnas. O evento deve terminar dentro do horário combinado em contrato.",
    active: true,
  },
  {
    icon: "sparkles",
    title: "Entrega e limpeza",
    description: "O espaço deve ser devolvido organizado e limpo. Caso seja necessário realizar limpeza extra, será cobrada taxa de R$ 250,00.",
    active: true,
  },
  {
    icon: "volume",
    title: "Som e ruído",
    description: SOUND_RULE_DESCRIPTION,
    active: true,
  },
  {
    icon: "car",
    title: "Estacionamento",
    description: "O estacionamento é realizado na rua, em frente ao local.",
    active: true,
  },
  {
    icon: "paw",
    title: "Animais",
    description: "Não é permitida a entrada de animais no espaço do evento.",
    active: true,
  },
  {
    icon: "cigarette",
    title: "Fumantes",
    description: "É proibido fumar em áreas cobertas. Utilize apenas as áreas externas permitidas.",
    active: true,
  },
  {
    icon: "palette",
    title: "Decoração",
    description: "A decoração é permitida desde que não danifique o espaço. Não é permitido usar pregos, parafusos ou fitas que prejudiquem paredes e estrutura.",
    active: true,
  },
  CHANGE_DATE_RULE,
];

/** Garante que a política de troca de data exista na lista (regra do espaço). */
function ensureChangeDateRule(rules: ContractRule[]): ContractRule[] {
  const exists = rules.some(
    (r) => r.icon === "calendar" || r.title.trim().toLowerCase() === CHANGE_DATE_RULE_TITLE.toLowerCase(),
  );
  return exists ? rules : [...rules, { ...CHANGE_DATE_RULE }];
}

export function normalizeContractRules(value: unknown): ContractRule[] {
  if (!Array.isArray(value)) return DEFAULT_CONTRACT_RULES;

  const rules = value
    .map((item) => {
      const rule = item as Partial<ContractRule>;
      if (!rule.title?.trim() || !rule.description?.trim()) return null;
      const title = rule.title.trim();
      const description = title === "Som e ruído" && rule.description.trim() === LEGACY_SOUND_RULE_DESCRIPTION
        ? SOUND_RULE_DESCRIPTION
        : rule.description.trim();
      return {
        icon: rule.icon || "users",
        title,
        description,
        active: rule.active !== false,
      } satisfies ContractRule;
    })
    .filter(Boolean) as ContractRule[];

  // Sempre garante a política de troca de data como regra do espaço.
  return ensureChangeDateRule(rules.length > 0 ? rules : DEFAULT_CONTRACT_RULES);
}
