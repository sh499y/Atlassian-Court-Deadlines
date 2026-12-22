// Date helpers on plain 'YYYY-MM-DD' strings.
//
// Court deadlines are calendar days, not instants: we never want a time zone to
// move a deadline by a day. Every date is handled as a UTC midnight and turned
// back into a 'YYYY-MM-DD' string, so the result is the same on any server.

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${iso}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function toIso(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso, days) {
  return toIso(new Date(parseIso(iso).getTime() + days * DAY_MS));
}

/** Same day-of-month `months` later; if that day does not exist, the last day of the month. */
export function addMonths(iso, months) {
  const d = parseIso(iso);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return toIso(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay))));
}

export function weekday(iso) {
  return WEEKDAYS[parseIso(iso).getUTCDay()];
}

export function isWeekend(iso) {
  const day = parseIso(iso).getUTCDay();
  return day === 0 || day === 6;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / DAY_MS);
}

/** "DD.MM.YYYY" (as printed on Polish letters) → 'YYYY-MM-DD', or null if not a real date. */
export function fromPolishDate(text) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  try {
    return toIso(parseIso(iso)) === iso ? iso : null;
  } catch {
    return null;
  }
}

/** 'YYYY-MM-DD' → 'DD.MM.YYYY' for display. */
export function toPolishDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/** Today's date in the firm's time zone (court deadlines follow local days). */
export function todayIn(timeZone = 'Europe/Warsaw', now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}
