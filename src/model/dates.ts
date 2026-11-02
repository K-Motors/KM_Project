// Dates are handled as integers: number of days since 1970-01-01 (UTC).
// This avoids any timezone or daylight saving time issue.

const DAY_MS = 86_400_000;

export function ymdToDay(y: number, m: number, d: number): number {
  return Math.round(Date.UTC(y, m, d) / DAY_MS);
}

export function dayParts(day: number): { y: number; m: number; d: number } {
  const dt = new Date(day * DAY_MS);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
}

export function isoToDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return ymdToDay(y, m - 1, d);
}

export function dayToISO(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: number): number {
  return new Date(day * DAY_MS).getUTCDay();
}

export function todayDay(): number {
  const n = new Date();
  return ymdToDay(n.getFullYear(), n.getMonth(), n.getDate());
}

export function mondayOf(day: number): number {
  return day - ((weekday(day) + 6) % 7);
}

export function isoWeek(day: number): number {
  const thursday = mondayOf(day) + 3;
  const jan1 = ymdToDay(dayParts(thursday).y, 0, 1);
  return Math.floor((thursday - jan1) / 7) + 1;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** dd/mm/yyyy */
export function formatDay(day: number): string {
  const { y, m, d } = dayParts(day);
  return `${pad(d)}/${pad(m + 1)}/${y}`;
}

/** dd/mm/yy */
export function formatShort(day: number): string {
  const { y, m, d } = dayParts(day);
  return `${pad(d)}/${pad(m + 1)}/${pad(y % 100)}`;
}

function validDay(y: number, m: number, d: number): number | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const day = ymdToDay(y, m - 1, d);
  const p = dayParts(day);
  return p.m === m - 1 && p.d === d ? day : null;
}

/** Accepts dd/mm/yyyy, dd/mm/yy, dd/mm (current year) and yyyy-mm-dd. */
export function parseDate(text: string): number | null {
  const s = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/.exec(s);
  if (m) {
    let y = m[3] ? +m[3] : new Date().getFullYear();
    if (y < 100) y += 2000;
    return validDay(y, +m[2], +m[1]);
  }
  return null;
}
