// Utilitário compartilhado de telefone (mesma lógica da edge function
// contract-intake, para exibição/normalização no front).

export function onlyDigits(s: string): string {
  return (s || "").replace(/\D/g, "");
}

/** Máscara BR: (99) 99999-9999 */
export function phoneMask(v: string): string {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function cpfMask(v: string): string {
  const d = onlyDigits(v).slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export function cepMask(v: string): string {
  const d = onlyDigits(v).slice(0, 8);
  return d.replace(/(\d{5})(\d)/, "$1-$2");
}

/** Canonicaliza para DDD+numero (remove +55/55 e zeros à esquerda). */
export function canonicalPhone(raw: string): string {
  let d = onlyDigits(raw);
  if (d.startsWith("0055")) d = d.slice(4);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 12 && d.startsWith("0")) d = d.slice(1);
  return d;
}
