// Domínio compartilhado do Portfólio (categorias, tipos, helpers de URL).

export const PORTFOLIO_CATEGORIES = [
  "Casamentos reais",
  "Aniversários",
  "Day use",
  "Área externa gramada",
  "Área interna/coberta",
  "Área gourmet",
  "Piscina",
  "Jardim e passarela",
  "Suíte da noiva",
  "Decorações e detalhes",
  "Bastidores e limpeza",
  "Eventos em família",
] as const;

// Imagens que já faziam parte do site antes do gerenciador de mídias.
// Elas são registradas no banco quando o administrador abre a aba Mídias,
// mantendo os arquivos estáticos e permitindo ocultar/excluir pelo CRM.
export const BUILTIN_PORTFOLIO_MEDIA = [
  ["/images/galeria/externa-1.jpeg", "Área externa gramada"],
  ["/images/galeria/externa-2.jpeg", "Área externa gramada"],
  ["/images/galeria/externa-3.jpeg", "Área externa gramada"],
  ["/images/galeria/externa-4.jpeg", "Área externa gramada"],
  ["/images/galeria/externa-5.jpeg", "Área externa gramada"],
  ["/images/galeria/externa-6.jpeg", "Área externa gramada"],
  ["/images/galeria/interna-1.jpeg", "Área interna/coberta"],
  ["/images/galeria/interna-2.jpeg", "Área interna/coberta"],
  ["/images/galeria/interna-3.jpeg", "Área interna/coberta"],
  ["/images/galeria/interna-4.jpeg", "Área interna/coberta"],
  ["/images/galeria/noiva-1.jpeg", "Suíte da noiva"],
  ["/images/galeria/noiva-2.jpeg", "Suíte da noiva"],
  ["/images/galeria/noiva-3.jpeg", "Suíte da noiva"],
  ["/images/galeria/piscina-1.jpeg", "Piscina"],
  ["/images/galeria/piscina-2.jpeg", "Piscina"],
  ["/images/galeria/piscina-3.jpeg", "Piscina"],
  ["/images/galeria/gourmet-1.jpeg", "Área gourmet"],
  ["/images/galeria/gourmet-2.jpeg", "Área gourmet"],
  ["/images/galeria/banheiro-1.jpeg", "Decorações e detalhes"],
  ["/images/galeria/banheiro-2.jpeg", "Decorações e detalhes"],
] as const;

export type PortfolioCategory = (typeof PORTFOLIO_CATEGORIES)[number];

export interface PortfolioMedia {
  id: string;
  title: string | null;
  description: string | null;
  category: string;
  media_type: "photo" | "video";
  file_path: string;
  thumb_path: string | null;
  featured: boolean;
  visible: boolean;
  sort_order: number;
  ai_suggested_category: string | null;
  is_360?: boolean;
}

export interface PortfolioSettings {
  id?: string;
  user_id?: string;
  headline: string | null;
  subheadline: string | null;
  hero_path: string | null;
  hero_type: string | null;
  whatsapp: string | null;
  instagram_handle: string | null;
  instagram_url: string | null;
  instagram_avatar_path?: string | null;
  instagram_following?: number | null;
  show_instagram: boolean | null;
  address: string | null;
  maps_url: string | null;
  values_text: string | null;
  diferenciais: string[] | null;
  estrutura: string[] | null;
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

/** URL pública de um arquivo do bucket `portfolio`. */
export function portfolioUrl(path: string | null | undefined): string {
  if (!path) return "";
  if (/^https?:\/\//.test(path)) return path;
  if (path.startsWith("/")) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/portfolio/${path}`;
}

/**
 * Sugestão de categoria por palavras-chave (fallback local, sem IA).
 * Usada quando a IA não está disponível ou como pré-sugestão instantânea.
 */
export function suggestCategoryByKeywords(text: string): string | null {
  const t = (text || "").toLowerCase();
  const rules: [RegExp, string][] = [
    [/piscina|pool/, "Piscina"],
    [/churrasq|gourmet|cozinha|bancada|churras/, "Área gourmet"],
    [/noiva|penteadeira|espelho|prepara|suíte|suite/, "Suíte da noiva"],
    [/altar|cerimôn|cerimon|casamento|noivos|corredor|cadeiras/, "Casamentos reais"],
    [/passarela|jardim/, "Jardim e passarela"],
    [/gramad|palmeira|externa|área externa/, "Área externa gramada"],
    [/salão|salao|coberto|mesas|interna/, "Área interna/coberta"],
    [/aniversário|aniversario|festa/, "Aniversários"],
    [/day\s?use|dayuse/, "Day use"],
    [/limpeza|bastidor|montagem/, "Bastidores e limpeza"],
    [/família|familia|confraterniz/, "Eventos em família"],
    [/decor|detalhe|flor|arranjo/, "Decorações e detalhes"],
  ];
  for (const [re, cat] of rules) if (re.test(t)) return cat;
  return null;
}
