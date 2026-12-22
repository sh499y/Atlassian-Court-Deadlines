// Resolvers called from the UI Kit frontends with `invoke(...)`.
//
// The issue key always comes from the Forge context, never from the payload, so a
// user cannot act on an issue other than the one they are looking at. All Jira
// calls run asUser(): Jira checks the user's own permissions.

import Resolver from '@forge/resolver';
import { confirmDeadline, dashboard, letterView, runEscalation } from '../service.js';
import { fromPolishDate, toIso, parseIso } from '../domain/dates.js';

const resolver = new Resolver();

function issueKeyFrom(context) {
  const key = context.extension?.issue?.key;
  if (!key) throw new Error('No issue in context.');
  return key;
}

/** A date typed or picked by the user: 'YYYY-MM-DD' (DatePicker) or 'DD.MM.YYYY'. */
function cleanDate(value) {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return toIso(parseIso(value));
  const iso = fromPolishDate(value);
  if (!iso) throw new Error(`Not a date: ${value}`);
  return iso;
}

// Issue panel: what was recognised, the deadline with its receipt, the proposed person.
// `serviceDate` (optional) = a date entered by the user because the letter has none.
resolver.define('getLetter', async ({ payload, context }) => {
  return letterView('user', issueKeyFrom(context), {
    serviceDate: cleanDate(payload?.serviceDate),
    by: 'you (preview)',
  });
});

// Issue panel: the lawyer confirms → deadline task with due date, person and receipt.
resolver.define('confirm', async ({ payload, context }) => {
  try {
    return await confirmDeadline(issueKeyFrom(context), { serviceDate: cleanDate(payload?.serviceDate) });
  } catch (err) {
    console.error('confirm failed', err);
    return { error: String(err?.message ?? err) };
  }
});

// "Firm deadlines": firm-wide on the global page (Apps menu), one space on the
// project page (space navigation). The project key comes from the Forge context.
resolver.define('getDashboard', async ({ context }) =>
  dashboard('user', { projectKey: context.extension?.project?.key ?? null })
);

// Dashboard button "Run escalation check now" (the same check runs daily).
resolver.define('runEscalation', async () => {
  try {
    return await runEscalation('user');
  } catch (err) {
    console.error('escalation failed', err);
    return { error: String(err?.message ?? err) };
  }
});

export const handler = resolver.getDefinitions();
