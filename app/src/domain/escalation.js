// Escalation ladder.
//
//   T−5 working days, status "To do"            → reminder to the person
//   T−2 working days, still "To do"             → yellow, person + deputy
//   T−1 working day, not "In progress" / "Done" → red, escalation to the partner
//   after the deadline, not "Done"              → overdue, partner + person
//
// Status categories are Jira's: 'new' (To do), 'indeterminate' (In progress), 'done'.

import { workingDaysBetween } from './calculator.js';

export const LEVELS = {
  done: { key: 'done', label: 'Done', color: 'green', rank: 0 },
  ok: { key: 'ok', label: 'On track', color: 'grey', rank: 1 },
  reminder: { key: 'reminder', label: 'Due soon', color: 'blue', rank: 2 },
  yellow: { key: 'yellow', label: 'At risk', color: 'yellow', rank: 3 },
  red: { key: 'red', label: 'Escalate to partner', color: 'red', rank: 4 },
  overdue: { key: 'overdue', label: 'Overdue – escalate to partner', color: 'red', rank: 5 },
};

/**
 * @param {{ deadline: string, today: string, statusCategory: 'new'|'indeterminate'|'done' }} input
 */
export function escalationLevel({ deadline, today, statusCategory }) {
  if (statusCategory === 'done') return { ...LEVELS.done, workingDaysLeft: null };
  const left = workingDaysBetween(today, deadline);
  const notStarted = statusCategory === 'new';
  let level = LEVELS.ok;
  if (today > deadline) level = LEVELS.overdue;
  else if (left <= 1 && notStarted) level = LEVELS.red;
  else if (left <= 2 && notStarted) level = LEVELS.yellow;
  else if (left <= 5 && notStarted) level = LEVELS.reminder;
  return { ...level, label: plainLabel(level.key, left), workingDaysLeft: left };
}

/** Plain-language label with the number of working days left (no "T−2" jargon). */
export function plainLabel(key, left) {
  const days = (n) => `${n} working day${n === 1 ? '' : 's'} left`;
  switch (key) {
    case 'reminder':
      return days(left);
    case 'yellow':
      return `${days(left)} – at risk`;
    case 'red':
      return left <= 0 ? 'Due today – escalate to partner' : 'Due next working day – escalate to partner';
    case 'overdue':
      return 'Overdue – escalate to partner';
    default:
      return LEVELS[key].label;
  }
}

/** Who must be told at this level (staff keys). */
export function notifyFor(level, { assigneeKey, deputyKey, partnerKey }) {
  const who = {
    reminder: [assigneeKey],
    yellow: [assigneeKey, deputyKey],
    red: [assigneeKey, partnerKey],
    overdue: [assigneeKey, partnerKey],
  }[level.key];
  return [...new Set((who ?? []).filter(Boolean))];
}

/**
 * Should a notification go out now? Only when the level is one that notifies
 * (reminder and above, task not done) and is higher than the last level we
 * notified about. The same level is never notified twice.
 * @param {{ key: string, rank: number }} level   current level
 * @param {{ level: string, rank: number } | null} lastState  saved `escalation-state`
 */
export function shouldNotify(level, lastState) {
  if (!level || level.rank < LEVELS.reminder.rank || level.key === 'done') return false;
  return level.rank > (lastState?.rank ?? 0);
}

// Jira priority follows the escalation level (rules, not AI). Names in order of
// preference: the first one that exists on the site is used; none → leave as is.
export const PRIORITY_BY_LEVEL = {
  ok: ['Medium'],
  reminder: ['High'],
  yellow: ['Highest', 'High'],
  red: ['Critical', 'Highest'],
  overdue: ['Critical', 'Highest'],
  done: null,
};

/** Preferred priority names for a level (null = do not change). */
export function priorityFor(levelKey) {
  return PRIORITY_BY_LEVEL[levelKey] ?? null;
}

/**
 * The priority to set for a level, given the priorities that exist on the site.
 * @param {string} levelKey
 * @param {{ id: string, name: string }[]} available
 * @returns {{ id: string, name: string } | null}
 */
export function pickPriority(levelKey, available) {
  const wanted = priorityFor(levelKey);
  if (!wanted) return null;
  for (const name of wanted) {
    const hit = available.find((p) => p.name?.toLowerCase() === name.toLowerCase());
    if (hit) return hit;
  }
  return null;
}
