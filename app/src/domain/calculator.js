// Deadline calculator (art. 165 KPC → art. 110–115 of the Civil Code).
//
// Deterministic: the same input always gives the same date, and the function
// returns every step of the calculation so the user can check it (the "receipt").
// No LLM is involved here, ever.
//
// Counting rules:
// - days: the day of service is not counted (11.01 + 7 days = 18.01);
// - weeks / months: the deadline ends on the day with the same name / date as the
//   day of service (no such date in the month = its last day);
// - ending on a Saturday, Sunday or public holiday → the next working day.

import { addDays, addMonths, isWeekend, weekday } from './dates.js';
import { holidayName } from './holidays.js';

const UNIT_LABEL = {
  days: ['day', 'days'],
  weeks: ['week', 'weeks'],
  months: ['month', 'months'],
};

function label(amount, unit) {
  const [one, many] = UNIT_LABEL[unit];
  return `${amount} ${amount === 1 ? one : many}`;
}

/** Why a date is not a working day, or null if it is one. */
export function dayOffReason(iso) {
  const holiday = holidayName(iso);
  if (holiday) return holiday;
  if (isWeekend(iso)) return weekday(iso) === 'Sat' ? 'Saturday' : 'Sunday';
  return null;
}

export function isWorkingDay(iso) {
  return dayOffReason(iso) === null;
}

/**
 * @param {{ start: string, amount: number, unit: 'days'|'weeks'|'months' }} input
 *   start = date of service (or other start event), 'YYYY-MM-DD'
 * @returns {{ deadline: string, rawEnd: string, shifts: {date: string, reason: string}[], steps: string[] }}
 */
export function computeDeadline({ start, amount, unit }) {
  if (!UNIT_LABEL[unit]) throw new Error(`Unknown period unit: ${unit}`);
  if (!Number.isInteger(amount) || amount < 1) throw new Error(`Bad period amount: ${amount}`);

  let rawEnd;
  if (unit === 'days') rawEnd = addDays(start, amount);
  else if (unit === 'weeks') rawEnd = addDays(start, amount * 7);
  else rawEnd = addMonths(start, amount);

  const steps = [`${start} (${weekday(start)}) + ${label(amount, unit)} = ${rawEnd} (${weekday(rawEnd)})`];
  const shifts = [];
  let day = rawEnd;
  for (let reason = dayOffReason(day); reason; reason = dayOffReason(day)) {
    shifts.push({ date: day, reason });
    steps.push(`${day} (${weekday(day)}) is ${reason} -> next day`);
    day = addDays(day, 1);
  }
  steps.push(`deadline: ${day} (${weekday(day)})`);
  return { deadline: day, rawEnd, shifts, steps };
}

/** Working days from `from` to `to` (positive if `to` is later; 0 if the same day). */
export function workingDaysBetween(from, to) {
  if (from === to) return 0;
  const sign = from < to ? 1 : -1;
  let count = 0;
  for (let d = from; d !== to; ) {
    d = addDays(d, sign);
    if (isWorkingDay(d)) count += sign;
  }
  return count;
}
