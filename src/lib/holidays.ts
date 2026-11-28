// Feriados nacionais BR (datas fixas + móveis calculadas)
// Usado tanto no frontend quanto na edge function (cópia espelhada via inline).

function easterSunday(year: number): Date {
  // Algoritmo de Meeus/Jones/Butcher
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function fmt(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getHolidaysMap(year: number): Record<string, string> {
  const easter = easterSunday(year);
  const carnavalSeg = addDays(easter, -48);
  const carnavalTer = addDays(easter, -47);
  const sextaSanta = addDays(easter, -2);
  const corpus = addDays(easter, 60);

  return {
    [`${year}-01-01`]: "Confraternização Universal",
    [fmt(carnavalSeg)]: "Carnaval (segunda)",
    [fmt(carnavalTer)]: "Carnaval (terça)",
    [fmt(sextaSanta)]: "Sexta-feira Santa",
    [fmt(easter)]: "Páscoa",
    [`${year}-04-21`]: "Tiradentes",
    [`${year}-05-01`]: "Dia do Trabalho",
    [fmt(corpus)]: "Corpus Christi",
    [`${year}-09-07`]: "Independência do Brasil",
    [`${year}-10-12`]: "Nossa Senhora Aparecida",
    [`${year}-11-02`]: "Finados",
    [`${year}-11-15`]: "Proclamação da República",
    [`${year}-11-20`]: "Consciência Negra",
    [`${year}-12-25`]: "Natal",
  };
}

export function getHolidayName(dateStr: string): string | null {
  const year = parseInt(dateStr.slice(0, 4), 10);
  const map = getHolidaysMap(year);
  return map[dateStr] || null;
}

export function isHoliday(dateStr: string): boolean {
  return getHolidayName(dateStr) !== null;
}
