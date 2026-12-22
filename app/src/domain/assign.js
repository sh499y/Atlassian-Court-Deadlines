// Who gets the deadline task. First matching rule wins:
//   1. the matter is in the register and its owner is available → the owner
//   2. the owner is absent today or in the last 3 days before the deadline → the owner's deputy
//   3. new matter / no owner → the least loaded available person in the practice area
//   4. nothing matches → the partner (the intake agent asks them)
// The reason is returned in plain words and saved with the task.

import { dayOffReason, isWorkingDay, workingDaysBetween } from './calculator.js';
import { addDays } from './dates.js';
import { repertoryOf } from './recognize.js';

export function absenceOn(person, iso) {
  return (person.absences ?? []).find((a) => a.from <= iso && iso <= a.to) ?? null;
}

/** Absent on `today` or on any of the last 3 days up to the deadline. */
export function absenceInWindow(person, today, deadline) {
  const days = [today];
  if (deadline) for (let i = 0; i < 3; i++) days.push(addDays(deadline, -i));
  for (const d of days) {
    const a = absenceOn(person, d);
    if (a) return a;
  }
  return null;
}

function absenceLabel(a) {
  return a.label ?? `${a.reason ?? 'absent'} ${a.from}–${a.to}`;
}

function firstName(person) {
  return person.name.split(' ')[0];
}

export function areaForCase(caseNumber, practiceAreas) {
  const rep = repertoryOf(caseNumber);
  return practiceAreas.find((a) => a.case_prefixes.includes(rep))?.key ?? null;
}

/**
 * @param {object} input
 * @param {string|null} input.caseNumber
 * @param {string|null} input.deadline 'YYYY-MM-DD'
 * @param {string} input.today 'YYYY-MM-DD'
 * @param {object} input.team  { staff, matters, practice_areas } (shape of samples/demo_team.json)
 * @param {Record<string, number>} [input.load] open deadlines per staff key in the next 14 days
 * @returns {{ person: object|null, rule: 1|2|3|4, reason: string }}
 */
export function assignTask({ caseNumber, deadline, today, team, load = {} }) {
  const byKey = new Map(team.staff.map((s) => [s.key, s]));
  const partner = team.staff.find((s) => s.role === 'partner') ?? null;
  const matter = caseNumber ? team.matters.find((m) => m.case_number === caseNumber) : null;
  const owner = matter ? byKey.get(matter.owner) : null;

  if (owner) {
    const away = absenceInWindow(owner, today, deadline);
    if (!away) {
      return { person: owner, rule: 1, reason: `${firstName(owner)} owns matter ${caseNumber}` };
    }
    const deputy = owner.deputy ? byKey.get(owner.deputy) : null;
    if (deputy && !absenceInWindow(deputy, today, deadline)) {
      return {
        person: deputy,
        rule: 2,
        reason: `${firstName(owner)} owns ${caseNumber} but is ${absenceLabel(away)}; deputy ${firstName(deputy)}`,
      };
    }
  }

  const area = caseNumber ? areaForCase(caseNumber, team.practice_areas ?? []) : matter?.area;
  if (area) {
    const candidates = team.staff
      .filter((s) => s.takes_new_matters && (s.areas ?? []).includes(area))
      .filter((s) => !absenceInWindow(s, today, deadline))
      .sort((a, b) => (load[a.key] ?? 0) - (load[b.key] ?? 0));
    if (candidates.length) {
      const p = candidates[0];
      const excluded = team.staff
        .filter((s) => s.takes_new_matters && (s.areas ?? []).includes(area))
        .map((s) => [s, absenceInWindow(s, today, deadline)])
        .filter(([, a]) => a)
        .map(([s, a]) => `${firstName(s)} ${absenceLabel(a)}`);
      const areaName = team.practice_areas.find((a) => a.key === area)?.name ?? area;
      return {
        person: p,
        rule: 3,
        reason:
          `${caseNumber ?? 'This matter'} is not in the register: ${areaName}, ` +
          `${firstName(p)} has the fewest open deadlines (${load[p.key] ?? 0} in 14 days)` +
          (excluded.length ? `; skipped: ${excluded.join(', ')}` : ''),
      };
    }
  }

  return {
    person: partner,
    rule: 4,
    reason: 'No owner, deputy or free lawyer in the practice area matched: the partner decides',
  };
}

/** 'YYYY-MM-DD' → 'DD.MM' for short ranges in the hand-over summary. */
function dm(iso) {
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
}

function range(a, b) {
  return a === b ? dm(a) : `${dm(a)}–${dm(b)}`;
}

/**
 * Which deadlines an absence really endangers. The person is back on the first
 * working day after `absence.to` and needs `bufferDays` working days to prepare a
 * filing, so only deadlines due on or before the last buffer day are handed over;
 * later ones stay with the person. Days off come from the same holiday calendar as
 * the deadline calculator, e.g. sick until Wed 23.12 → back Mon 28.12 (24–27.12 off)
 * → buffer 28–29.12 → hand over deadlines due by 29.12.
 * An absence without an end date (to = 9999-12-31) hands over everything.
 *
 * @param {{ key: string, deadline: string }[]} tasks
 * @param {{ from: string, to: string, reason?: string }} absence
 * @param {number} [bufferDays]
 * @returns {{ move: object[], keep: object[], returnDay: string|null, horizon: string|null, summary: string }}
 */
export function handOverWindow(tasks, absence, bufferDays = 2) {
  if (absence.to >= '9999-01-01') {
    return { move: [...tasks], keep: [], returnDay: null, horizon: null, summary: 'no end date given: all open deadlines are handed over' };
  }
  let returnDay = addDays(absence.to, 1);
  const off = [];
  while (!isWorkingDay(returnDay)) {
    off.push(returnDay);
    returnDay = addDays(returnDay, 1);
  }
  let horizon = returnDay;
  for (let n = 1; n < bufferDays; ) {
    horizon = addDays(horizon, 1);
    if (isWorkingDay(horizon)) n++;
  }
  const parts = [`${range(absence.from, absence.to)} ${absence.reason ?? 'absent'}`];
  if (off.length) {
    const why = [...new Set(off.map(dayOffReason))].join(', ');
    parts.push(`${range(off[0], off[off.length - 1])} days off (${why})`);
  }
  parts.push(`back ${dm(returnDay)}`);
  if (bufferDays > 0) parts.push(`${range(returnDay, horizon)} buffer (${bufferDays} working day${bufferDays === 1 ? '' : 's'} to prepare)`);
  const sorted = [...tasks].sort((a, b) => a.deadline.localeCompare(b.deadline));
  return {
    move: sorted.filter((t) => t.deadline <= horizon),
    keep: sorted.filter((t) => t.deadline > horizon),
    returnDay,
    horizon,
    summary: `${parts.join(' · ')} → hand over deadlines due by ${dm(horizon)}`,
  };
}

/**
 * Hand-over plan (Rovo "hand-over-deadlines"): an ad-hoc absence of `personKey`
 * (e.g. sick until a date) and their open deadline tasks → who takes each task.
 * Order per task: the person's deputy if available (today and the last 3 days
 * before the deadline) → the least loaded available lawyer in the matter's practice
 * area → the partner. Pure: nothing is stored, the caller applies the plan.
 *
 * @param {object} input
 * @param {{ key: string, caseNumber: string|null, deadline: string }[]} input.tasks
 * @param {string} input.personKey
 * @param {{ from: string, to: string, label: string }} input.absence  ad-hoc absence
 * @param {string} input.today
 * @param {object} input.team
 * @param {Record<string, number>} [input.load] open deadlines per staff key
 * @returns {{ key: string, to: object|null, rule: 'deputy'|'least loaded'|'partner', reason: string }[]}
 */
export function handOverPlan({ tasks, personKey, absence, today, team, load = {} }) {
  const staff = team.staff.map((s) => (s.key === personKey ? { ...s, absences: [...(s.absences ?? []), absence] } : s));
  const byKey = new Map(staff.map((s) => [s.key, s]));
  const person = byKey.get(personKey);
  const partner = staff.find((s) => s.role === 'partner') ?? null;
  const running = { ...load };
  const who = firstName(person);
  const plan = [];

  for (const t of [...tasks].sort((a, b) => a.deadline.localeCompare(b.deadline))) {
    let to = null;
    let rule = 'partner';
    const deputy = person.deputy ? byKey.get(person.deputy) : null;
    if (deputy && !absenceInWindow(deputy, today, t.deadline)) {
      to = deputy;
      rule = 'deputy';
    } else {
      const area = t.caseNumber ? areaForCase(t.caseNumber, team.practice_areas ?? []) : null;
      const candidates = staff
        .filter((s) => s.key !== personKey && s.takes_new_matters && area && (s.areas ?? []).includes(area))
        .filter((s) => !absenceInWindow(s, today, t.deadline))
        .sort((a, b) => (running[a.key] ?? 0) - (running[b.key] ?? 0));
      if (candidates.length) {
        to = candidates[0];
        rule = 'least loaded';
      } else {
        to = partner;
      }
    }
    if (to) running[to.key] = (running[to.key] ?? 0) + 1;
    const how = { deputy: 'deputy', 'least loaded': 'fewest open deadlines in the area', partner: 'nobody else available: partner' }[rule];
    plan.push({ key: t.key, to, rule, reason: `${who} ${absence.label} – handed over to ${to ? firstName(to) : 'nobody'} (${how})` });
  }
  return plan;
}

/**
 * Workload rebalance plan (Rovo "rebalance-workload"). Pure: the caller applies it.
 * Looks at open deadlines due in the next `horizonDays` calendar days, per lawyer who
 * is available today and takes matters. A lawyer is overloaded when they have at
 * least 2 such deadlines and either ≥ 2× the team average or ≥ 3 due within 3
 * working days. Their latest deadlines are moved (earliest stay: they know them
 * best) to the least loaded available lawyer in the matter's practice area, only
 * while the move really evens things out, until they are at the average (rounded up).
 *
 * @param {{ key: string, staffKey: string|null, caseNumber: string|null, deadline: string }[]} input.tasks open tasks
 * @returns {{ loads: Record<string, number>, average: number, overloaded: string[], moves: { key: string, from: object, to: object, reason: string }[] }}
 */
export function rebalancePlan({ tasks, today, team, horizonDays = 14 }) {
  const until = addDays(today, horizonDays);
  const lawyers = team.staff.filter((s) => s.takes_new_matters && !absenceOn(s, today));
  const byKey = new Map(team.staff.map((s) => [s.key, s]));
  const inHorizon = tasks.filter((t) => t.deadline <= until && lawyers.some((l) => l.key === t.staffKey));
  const loads = Object.fromEntries(lawyers.map((l) => [l.key, 0]));
  for (const t of inHorizon) loads[t.staffKey]++;
  const average = lawyers.length ? inHorizon.length / lawyers.length : 0;
  const target = Math.ceil(average);

  const overloaded = lawyers
    .filter((l) => {
      const mine = inHorizon.filter((t) => t.staffKey === l.key);
      const urgent = mine.filter((t) => workingDaysBetween(today, t.deadline) <= 3).length;
      return mine.length >= 2 && (mine.length >= 2 * average || urgent >= 3);
    })
    .map((l) => l.key);

  const moves = [];
  for (const fromKey of overloaded) {
    const from = byKey.get(fromKey);
    const mine = inHorizon.filter((t) => t.staffKey === fromKey).sort((a, b) => b.deadline.localeCompare(a.deadline));
    for (const t of mine) {
      if (loads[fromKey] <= target) break;
      const area = t.caseNumber ? areaForCase(t.caseNumber, team.practice_areas ?? []) : null;
      const to = lawyers
        .filter((l) => l.key !== fromKey && area && (l.areas ?? []).includes(area))
        .filter((l) => !absenceInWindow(l, today, t.deadline))
        .sort((a, b) => loads[a.key] - loads[b.key])[0];
      if (!to || loads[to.key] + 1 >= loads[fromKey]) continue; // no one, or it would not even things out
      const reason =
        `${firstName(from)} has ${loads[fromKey]} deadlines in the next ${horizonDays} days ` +
        `(team average ${average.toFixed(1)}) – moved to ${firstName(to)}, who has ${loads[to.key]}`;
      loads[fromKey]--;
      loads[to.key]++;
      moves.push({ key: t.key, from, to, reason });
    }
  }
  return { loads: Object.fromEntries(lawyers.map((l) => [l.key, inHorizon.filter((t) => t.staffKey === l.key).length])), average, overloaded, moves };
}
