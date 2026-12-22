// Keeps the Jira Timeline / Calendar in sync with the computed deadlines.
//
// - Letter issue: Due date = deadline only (no Start date), so the Calendar shows
//   each letter once, on its deadline day, instead of a long service→deadline span.
// - Deadline sub-task: Start date = service date (its due date is the deadline), so
//   the Timeline shows a bar from service to deadline when the letter is expanded.
//
// "Start date" is a custom field in team-managed spaces: its id is looked up in the
// issue's edit metadata, and a field that is not on the issue's screen is skipped.
// Only values that differ are written (idempotent). Never throws.

import { editableFields, getIssue, updateFields } from './jira.js';

function startDateFieldId(fields) {
  const entry = Object.entries(fields).find(
    ([, f]) =>
      f?.name?.toLowerCase() === 'start date' ||
      /jpo-custom-field-baseline-start|start-date/i.test(f?.schema?.custom ?? '')
  );
  return entry?.[0] ?? null;
}

/**
 * @param {'user'|'app'} as
 * @param {string} key issue key
 * @param {{ start?: string|null, due?: string|null }} dates 'YYYY-MM-DD';
 *   start: undefined = leave as is, null = clear, a date = set
 *   due:   undefined/null = leave as is, a date = set
 * @returns {Promise<string[]>} names of the fields that were changed
 */
export async function syncTimelineDates(as, key, { start, due } = {}) {
  try {
    const fields = await editableFields(as, key);
    const startId = start !== undefined ? startDateFieldId(fields) : null;
    const wanted = {};
    if (due && fields.duedate) wanted.duedate = due;
    if (startId) wanted[startId] = start;
    if (!Object.keys(wanted).length) return [];
    const current = (await getIssue(as, key, Object.keys(wanted).join(','))).fields ?? {};
    const update = {};
    for (const [id, value] of Object.entries(wanted)) {
      if ((current[id] ?? null) !== (value ?? null)) update[id] = value;
    }
    if (!Object.keys(update).length) return [];
    await updateFields(as, key, update);
    return Object.keys(update).map((k) => (k === 'duedate' ? 'due date' : start === null ? 'start date cleared' : 'start date'));
  } catch (err) {
    console.warn(`[timeline] ${key}: dates not set`, String(err?.message ?? err));
    return [];
  }
}
