/**
 * Documento do cliente — CPF (pessoa física) ou CNPJ (pessoa jurídica).
 *
 * O banco guarda tudo na mesma coluna `clients.cpf` (text, sem constraint),
 * então o que muda é só a máscara, o rótulo e a validação de tamanho.
 *
 *  - 11 dígitos → CPF   → 000.000.000-00
 *  - 14 dígitos → CNPJ  → 00.000.000/0000-00
 */

export type DocKind = "cpf" | "cnpj" | "unknown";

/** Só os dígitos, limitado a 14 (tamanho do CNPJ). */
export function docDigits(value: string | null | undefined): string {
  return String(value ?? "").replace(/\D/g, "").slice(0, 14);
}

/** Descobre se é CPF ou CNPJ pelo número de dígitos. */
export function docKind(value: string | null | undefined): DocKind {
  const n = docDigits(value).length;
  if (n === 11) return "cpf";
  if (n === 14) return "cnpj";
  return "unknown";
}

/**
 * Máscara dinâmica, aplicada enquanto o usuário digita.
 * Até 11 dígitos formata como CPF; do 12º em diante vira CNPJ.
 */
export function formatDoc(value: string | null | undefined): string {
  const d = docDigits(value);

  if (d.length <= 11) {
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }

  // 12 a 14 dígitos → CNPJ
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Rótulo correto para exibir junto do número. */
export function docLabel(value: string | null | undefined): string {
  const kind = docKind(value);
  if (kind === "cpf") return "CPF";
  if (kind === "cnpj") return "CNPJ";
  return "CPF/CNPJ";
}

/** Aceita vazio (campo opcional), 11 dígitos ou 14 dígitos. */
export function isValidDocLength(value: string | null | undefined): boolean {
  const n = docDigits(value).length;
  return n === 0 || n === 11 || n === 14;
}

/** Mensagem padrão de erro de validação. */
export const DOC_LENGTH_ERROR = "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos)";

/** Tamanho máximo do campo já formatado (18 = CNPJ com máscara). */
export const DOC_MAX_LENGTH = 18;

export const DOC_PLACEHOLDER = "CPF ou CNPJ";

/** "CPF: 000.000.000-00" / "CNPJ: 00.000.000/0000-00" — para contrato e PDF. */
export function docLine(value: string | null | undefined, fallback = "Não informado"): string {
  const formatted = formatDoc(value);
  if (!formatted) return `CPF/CNPJ: ${fallback}`;
  return `${docLabel(value)}: ${formatted}`;
}

/**
 * Mascaramento para logs de auditoria — preserva o tipo do documento,
 * mostrando só o começo e o fim.
 *   CPF  123.456.789-01     → 123.***.***-01
 *   CNPJ 12.345.678/0001-95 → 12.***.***\/****-95
 */
export function maskDoc(value: string | null | undefined): string | null {
  const d = docDigits(value);
  if (!d) return null;
  if (d.length === 14) return `${d.slice(0, 2)}.***.***/****-${d.slice(12)}`;
  if (d.length === 11) return `${d.slice(0, 3)}.***.***-${d.slice(9)}`;
  return `${d.slice(0, 2)}***${d.slice(-2)}`;
}
