// Shared contact/display helpers.

/** Build a wa.me link from a BR phone, optionally with a prefilled message. */
export function waLink(phone: string, text?: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  const full = digits.length <= 11 ? `55${digits}` : digits;
  const base = `https://wa.me/${full}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** Up to 2 uppercase initials from a name. */
export function initials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Deterministic pleasant background color from a string (HSL). */
export function colorFromString(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return `hsl(${h} 52% 42%)`;
}
