// Polish public holidays (days free from work, ustawa z 18.01.1951 o dniach wolnych od pracy).
//
// Computed for any year instead of a hard-coded list, so the app keeps working
// after the demo year. Movable feasts follow Easter (Gregorian computus).
// Christmas Eve (24.12) is a public holiday from 2025.

import { addDays, toIso } from './dates.js';

const FIXED = [
  ['01-01', "New Year's Day"],
  ['01-06', 'Epiphany'],
  ['05-01', 'Labour Day'],
  ['05-03', 'Constitution Day'],
  ['08-15', 'Assumption Day'],
  ['11-01', "All Saints' Day"],
  ['11-11', 'Independence Day'],
  ['12-25', 'Christmas Day'],
  ['12-26', 'Second Day of Christmas'],
];

/** Easter Sunday for a Gregorian year (anonymous Gregorian algorithm). */
export function easterSunday(year) {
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
  return toIso(new Date(Date.UTC(year, month - 1, day)));
}

const cache = new Map();

/** Map 'YYYY-MM-DD' → holiday name for one year. */
export function holidaysForYear(year) {
  if (cache.has(year)) return cache.get(year);
  const map = new Map();
  for (const [md, name] of FIXED) map.set(`${year}-${md}`, name);
  if (year >= 2025) map.set(`${year}-12-24`, 'Christmas Eve');
  const easter = easterSunday(year);
  map.set(easter, 'Easter Sunday');
  map.set(addDays(easter, 1), 'Easter Monday');
  map.set(addDays(easter, 49), 'Pentecost');
  map.set(addDays(easter, 60), 'Corpus Christi');
  cache.set(year, map);
  return map;
}

/** Holiday name for a date, or null. */
export function holidayName(iso) {
  return holidaysForYear(Number(iso.slice(0, 4))).get(iso) ?? null;
}
