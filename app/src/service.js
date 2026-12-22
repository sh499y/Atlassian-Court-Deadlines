// Application services shared by the issue panel, the dashboard, the trigger and
// the Rovo actions. Jira is the database:
//
//   letter issue   labels  court-letter + deadline-to-confirm | agent-review | deadline-confirmed
//                  property letter-analysis (summary written by the trigger)
//   deadline task  sub-task of the letter, label court-deadline, due date, assignee,
//                  property deadline-receipt (the full receipt, a snapshot)

import { analyzeLetter, basisLine, buildReceipt } from './domain/analyze.js';
import { assignTask, handOverPlan, handOverWindow, rebalancePlan } from './domain/assign.js';
import { addDays, fromPolishDate, parseIso, todayIn, toIso, toPolishDate } from './domain/dates.js';
import { escalationLevel, notifyFor, pickPriority, shouldNotify } from './domain/escalation.js';
import { computeDeadline, dayOffReason, workingDaysBetween } from './domain/calculator.js';
import { RULES, findRule, parsePeriod } from './domain/rules.js';
import { pdfPages } from './domain/pdftext.js';
import { TEAM } from './config/team.js';
import { syncTimelineDates } from './timeline.js';
import {
  adf,
  addComment,
  doTransition,
  getTransitions,
  attachmentLink,
  siteUrl,
  editableFields,
  listPriorities,
  updateFields,
  assignIssue,
  createIssue,
  downloadAttachment,
  findUserByName,
  getIssue,
  getProperty,
  myself,
  pdfAttachments,
  searchJql,
  setProperty,
  subtaskTypeId,
  updateLabels,
} from './jira.js';

export const LABELS = {
  letter: 'court-letter',
  toConfirm: 'deadline-to-confirm',
  agentReview: 'agent-review',
  confirmed: 'deadline-confirmed',
  deadline: 'court-deadline',
  spam: 'spam',
  correspondence: 'correspondence',
};
export const RECEIPT_PROPERTY = 'deadline-receipt';
export const ANALYSIS_PROPERTY = 'letter-analysis';
export const ESCALATION_PROPERTY = 'escalation-state';

export const today = () => todayIn(TEAM.firm.timezone);

/** ~120 characters on each side of a quote, for showing it highlighted in context. */
export function snippet(text, ev, radius = 120) {
  if (!ev) return null;
  const from = Math.max(0, ev.start - radius);
  const to = Math.min(text.length, ev.end + radius);
  return {
    before: (from > 0 ? '…' : '') + text.slice(from, ev.start),
    quote: text.slice(ev.start, ev.end),
    after: text.slice(ev.end, to) + (to < text.length ? '…' : ''),
    page: ev.page,
  };
}

function snippets(analysis) {
  const out = {};
  for (const field of ['serviceDate', 'letterType', 'period', 'caseNumber']) {
    out[field] = snippet(analysis.text, analysis.evidence[field]);
  }
  return out;
}

/** What we keep about an attachment: id, name and its download URL (Jira's `content` link). */
function attachmentInfo(att, site) {
  return { id: att.id, filename: att.filename, url: attachmentLink(site, att) };
}

/** Reads every PDF on the issue and returns the analysis of the first one that looks like a court letter. */
export async function analyzePdfs(as, issue, options = {}) {
  const pdfs = pdfAttachments(issue);
  const site = pdfs.length ? await siteUrl(as) : null;
  const results = [];
  for (const att of pdfs) {
    try {
      const { pages } = await pdfPages(await downloadAttachment(as, att.id));
      results.push({ attachment: attachmentInfo(att, site), analysis: analyzeLetter(pages, options) });
    } catch (err) {
      console.error(`PDF ${att.filename} on ${issue.key} could not be read`, err);
      results.push({ attachment: attachmentInfo(att, site), error: String(err?.message ?? err) });
    }
  }
  const rank = (r) => (!r.analysis ? 9 : { ready: 0, needs_service_date: 1, needs_period: 2, unknown_type: 3, no_text: 4, not_a_letter: 5 }[r.analysis.status]);
  results.sort((a, b) => rank(a) - rank(b));
  return { best: results[0] ?? null, all: results };
}

/** Open deadline tasks per staff key in the next 14 days (for the "least loaded" rule). */
async function loadByStaff(as) {
  const until = addDays(today(), 14);
  const tasks = await searchJql(as, `labels = ${LABELS.deadline} AND statusCategory != Done AND duedate <= "${until}"`, {
    fields: ['duedate'],
    properties: [RECEIPT_PROPERTY],
  });
  const load = {};
  for (const t of tasks) {
    const k = t.properties?.[RECEIPT_PROPERTY]?.assignment?.staffKey;
    if (k) load[k] = (load[k] ?? 0) + 1;
  }
  return load;
}

function assignmentView(a) {
  return a.person
    ? { staffKey: a.person.key, name: a.person.name, rule: a.rule, reason: a.reason }
    : { staffKey: null, name: null, rule: a.rule, reason: a.reason };
}

async function existingDeadlineTask(as, letterKey) {
  const tasks = await searchJql(as, `parent = "${letterKey}" AND labels = ${LABELS.deadline}`, {
    fields: ['summary', 'duedate', 'status', 'assignee'],
    properties: [RECEIPT_PROPERTY],
    maxResults: 5,
  });
  const t = tasks[0];
  return t ? { key: t.key, summary: t.fields.summary, receipt: t.properties?.[RECEIPT_PROPERTY] ?? null } : null;
}

/** Reads the letter issue: existing deadline task, best PDF analysis, proposed assignment. */
async function letterState(as, issueKey, { serviceDate, by } = {}) {
  const issue = await getIssue(as, issueKey);
  // The panel is also shown on our own deadline sub-tasks: show their receipt there.
  if ((issue.fields.labels ?? []).includes(LABELS.deadline)) {
    const receipt = await getProperty(as, issueKey, RECEIPT_PROPERTY);
    return { issue, deadlineTask: { receipt, letterKey: receipt?.letterIssueKey ?? issue.fields.parent?.key ?? null } };
  }
  const existing = await existingDeadlineTask(as, issueKey);
  if (existing) return { issue, existing };
  const options = serviceDate ? { serviceDateOverride: { value: serviceDate, by } } : {};
  const { best, all } = await analyzePdfs(as, issue, options);
  let assignment = null;
  if (best?.analysis?.status === 'ready') {
    const a = best.analysis;
    assignment = assignmentView(
      assignTask({ caseNumber: a.caseNumber, deadline: a.deadline, today: today(), team: TEAM, load: await loadByStaff(as) })
    );
  }
  return { issue, best, pdfCount: all.length, assignment };
}

/** The Jira account for a staff member: their `jira_user` mapping, else a user with their name. */
async function jiraUserFor(staffKey, as = 'user') {
  const person = TEAM.staff.find((s) => s.key === staffKey);
  if (!person) return null;
  for (const name of [person.jira_user, person.name].filter(Boolean)) {
    const u = await findUserByName(as, name).catch(() => null);
    if (u) return u;
  }
  return null;
}

/** Everything the issue panel shows. */
export async function letterView(as, issueKey, options = {}) {
  const { existing, deadlineTask, best, pdfCount, assignment } = await letterState(as, issueKey, options);
  if (deadlineTask) return { issueKey, deadlineTask };
  if (existing) return { issueKey, confirmed: existing };
  if (!best) return { issueKey, noPdf: true };
  if (!best.analysis) return { issueKey, error: best.error, attachment: best.attachment };
  const { text, ...rest } = best.analysis; // the full text stays on the server
  return {
    issueKey,
    attachment: best.attachment,
    otherPdfs: pdfCount - 1,
    analysis: { ...rest, basis: basisLine(best.analysis), snippets: snippets(best.analysis) },
    assignment,
    today: today(),
  };
}

function taskSummary(a, assignment) {
  return `[${a.caseNumber ?? 'no case no.'}] ${a.rule.action} – due ${toPolishDate(a.deadline)}${assignment.name ? ` – ${assignment.name}` : ''}`;
}

function receiptAdf(receipt, assignment) {
  const s = receipt.snippets;
  return adf.doc(
    adf.heading(`Deadline ${toPolishDate(receipt.deadline)} – receipt`),
    adf.p(adf.strong('1. Source. '), s.serviceDate ? `Page ${s.serviceDate.page}: "${s.serviceDate.quote}"` : `Service date ${receipt.source.serviceDateSource}`),
    receipt.attachment?.url
      ? adf.p(
          'Original letter: ',
          adf.link(`${receipt.attachment.filename} (page ${s.serviceDate?.page ?? s.letterType?.page ?? 1})`, receipt.attachment.url),
          receipt.letterUrl ? ' · Letter issue: ' : null,
          receipt.letterUrl ? adf.link(receipt.letterIssueKey, receipt.letterUrl) : null
        )
      : null,
    s.letterType ? adf.p(`Letter type: "${s.letterType.quote}"`) : null,
    s.period ? adf.p(`Period in the letter: "${s.period.quote}"`) : null,
    adf.p(adf.strong('2. Rule. '), `${receipt.rule.action}, ${receipt.rule.period.amount} ${receipt.rule.period.unit} from service, ${receipt.rule.legalBasis}`),
    adf.p(adf.strong('3. Calculation.')),
    adf.list(receipt.calculation.steps),
    adf.p(adf.strong('Assigned: '), `${assignment.name ?? 'nobody'} – ${assignment.reason}`),
    assignment.fallbackNote ? adf.p(assignment.fallbackNote) : null,
    adf.p(`Computed by rules, not by AI. Confirmed by ${receipt.confirmedByName} on ${receipt.confirmedAt.slice(0, 10)}.`)
  ).content;
}

/**
 * Creates the deadline task after a lawyer confirms. The analysis is recomputed
 * here from the PDF: the frontend only says "confirm", it never sends dates.
 */
export async function confirmDeadline(issueKey, { serviceDate } = {}) {
  const me = await myself('user');
  const { issue, existing, best, assignment: proposed } = await letterState('user', issueKey, { serviceDate, by: me.displayName });
  if (!issue || (issue.fields.labels ?? []).includes(LABELS.deadline)) throw new Error('This is a deadline task, not a letter.');
  if (existing) return { alreadyConfirmed: existing.key };
  if (best?.analysis?.status !== 'ready') {
    throw new Error(best?.analysis?.question ?? 'Nothing to confirm on this issue.');
  }
  const a = best.analysis;
  const view = { assignment: proposed };
  const confirmedAt = new Date().toISOString();
  const receipt = {
    ...buildReceipt(a, { letterIssueKey: issueKey, attachment: best.attachment, confirmedBy: me.accountId, confirmedAt }),
    confirmedByName: me.displayName,
    letterUrl: (await siteUrl('user')) ? `${await siteUrl('user')}/browse/${issueKey}` : null,
    basis: basisLine(a),
    snippets: snippets(a),
  };

  // Who gets the task in Jira: the staff member's account, or, if the firm's
  // person has no Jira account on this site, the lawyer who confirmed (said openly).
  const jiraUser = await jiraUserFor(view.assignment.staffKey);
  const fallback = !jiraUser;
  const jiraAccountId = jiraUser?.accountId ?? me.accountId;
  const jiraAssigneeName = jiraUser?.displayName ?? me.displayName;
  const assignment = {
    ...view.assignment,
    jiraAccountId,
    jiraAssigneeName,
    fallbackToConfirmer: fallback,
    fallbackNote: fallback
      ? `${view.assignment.name ?? 'The proposed person'} has no Jira account on this site – assigned to ${me.displayName}, who confirmed the deadline. Map staff to Jira users in src/config/team.js (jira_user).`
      : null,
  };
  receipt.assignment = assignment;

  const projectKey = issue.fields.project.key;
  const fields = {
    project: { key: projectKey },
    parent: { key: issueKey },
    issuetype: { id: await subtaskTypeId('user', projectKey) },
    summary: taskSummary(a, assignment),
    duedate: a.deadline,
    labels: [LABELS.deadline],
    description: adf.doc(...receiptAdf(receipt, assignment)),
    assignee: { accountId: jiraAccountId },
  };
  const created = await createIssue('user', fields);
  // Initial Jira priority from the escalation level at confirm time.
  const startLevel = escalationLevel({ deadline: a.deadline, today: today(), statusCategory: 'new' });
  const sitePriorities = await listPriorities('user').catch(() => []);
  await applyPriority('user', created.key, startLevel.key, null, sitePriorities);
  // The letter (parent) shows the same priority on the Board.
  await applyPriority('user', issueKey, startLevel.key, null, sitePriorities);
  // Calendar: the letter appears once, on its deadline; Timeline: the sub-task bar starts at service.
  await syncTimelineDates('user', issueKey, { due: a.deadline, start: null });
  await syncTimelineDates('user', created.key, { start: a.serviceDate });

  await setProperty('user', created.key, RECEIPT_PROPERTY, receipt);
  await updateLabels('user', issueKey, { add: [LABELS.letter, LABELS.confirmed], remove: [LABELS.toConfirm, LABELS.agentReview] });
  await addComment(
    'user',
    issueKey,
    adf.doc(
      adf.p(
        adf.strong(`Deadline confirmed: ${toPolishDate(a.deadline)}`),
        ` (${receipt.basis}). Task ${created.key} for ${assignment.name ?? 'nobody'}: ${assignment.reason}.`
      ),
      assignment.fallbackNote ? adf.p(assignment.fallbackNote) : null
    )
  );
  return {
    created: created.key,
    deadline: a.deadline,
    assignee: assignment.name,
    jiraAssignee: jiraAssigneeName,
    fallbackToConfirmer: fallback,
    fallbackNote: assignment.fallbackNote,
  };
}

/** "project = KEY AND " for a valid project key, '' otherwise (keys are never taken raw into JQL). */
function projectClause(projectKey) {
  return projectKey && /^[A-Z][A-Z0-9_]{0,19}$/.test(projectKey) ? `project = "${projectKey}" AND ` : '';
}

/** All deadline tasks with their receipt and live escalation level, sorted by due date. */
export async function listDeadlines(as, { days = null, projectKey = null } = {}) {
  let jql = `${projectClause(projectKey)}labels = ${LABELS.deadline}`;
  if (days) jql += ` AND duedate <= "${addDays(today(), days)}"`;
  const tasks = await searchJql(as, `${jql} ORDER BY duedate ASC`, {
    fields: ['summary', 'duedate', 'status', 'assignee', 'parent', 'priority'],
    properties: [RECEIPT_PROPERTY, ESCALATION_PROPERTY],
  });
  const t0 = today();
  return tasks.map((t) => {
    const r = t.properties?.[RECEIPT_PROPERTY] ?? null;
    const statusCategory = t.fields.status?.statusCategory?.key ?? 'new';
    const deadline = t.fields.duedate ?? r?.deadline;
    return {
      key: t.key,
      summary: t.fields.summary,
      deadline,
      status: t.fields.status?.name,
      statusCategory,
      assignee: r?.assignment?.name ?? t.fields.assignee?.displayName ?? null,
      jiraAssignee: t.fields.assignee?.displayName ?? null,
      jiraAssigneeId: t.fields.assignee?.accountId ?? null,
      priority: t.fields.priority?.name ?? null,
      staffKey: r?.assignment?.staffKey ?? null,
      caseNumber: r?.caseNumber ?? null,
      action: r?.rule?.action ?? null,
      basis: r?.basis ?? null,
      letterKey: t.fields.parent?.key ?? r?.letterIssueKey ?? null,
      level: deadline ? escalationLevel({ deadline, today: t0, statusCategory }) : null,
      receipt: r,
      escalation: t.properties?.[ESCALATION_PROPERTY] ?? null,
    };
  });
}

export async function lettersToConfirm(as, { projectKey = null } = {}) {
  const issues = await searchJql(as, `${projectClause(projectKey)}labels in (${LABELS.toConfirm}, ${LABELS.agentReview}) ORDER BY created DESC`, {
    fields: ['summary', 'labels', 'created'],
    properties: [ANALYSIS_PROPERTY],
    maxResults: 50,
  });
  return issues.map((i) => ({
    key: i.key,
    summary: i.fields.summary,
    needsReview: (i.fields.labels ?? []).includes(LABELS.agentReview),
    analysis: i.properties?.[ANALYSIS_PROPERTY] ?? null,
  }));
}

/** Dashboard data: firm-wide (global page) or one space (project page, `projectKey`). */
export async function dashboard(as, { projectKey = null } = {}) {
  const [deadlines, toConfirm] = await Promise.all([listDeadlines(as, { projectKey }), lettersToConfirm(as, { projectKey })]);
  const open = deadlines.filter((d) => d.statusCategory !== 'done');
  // "Next 3 weeks" strip: 21 calendar days from today, days off marked with the reason.
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const t0 = today();
  const strip = Array.from({ length: 21 }, (_, i) => {
    const date = addDays(t0, i);
    return { date, weekday: WD[new Date(`${date}T00:00:00Z`).getUTCDay()], day: date.slice(8, 10), off: dayOffReason(date) };
  });
  return {
    strip,
    today: today(),
    projectKey: projectClause(projectKey) ? projectKey : null,
    tiles: {
      open: open.length,
      atRisk: open.filter((d) => ['reminder', 'yellow'].includes(d.level?.key)).length,
      escalated: open.filter((d) => ['red', 'overdue'].includes(d.level?.key)).length,
      toConfirm: toConfirm.length,
    },
    deadlines,
    toConfirm,
  };
}

/**
 * Escalation check (F8): for every open deadline task whose level went up since the
 * last notification, post ONE comment mentioning the people who must act
 * (assignee; + deputy at "at risk"; + partner at "escalate" / overdue) and remember
 * the level in the `escalation-state` property, so the same level is never sent twice.
 * Runs daily from a scheduled trigger (asApp) and from the dashboard button (asUser).
 */
export async function runEscalation(as) {
  const partner = TEAM.staff.find((p) => p.role === 'partner');
  const tasks = (await listDeadlines(as)).filter((d) => d.statusCategory !== 'done');

  // Keeps the Jira Timeline/Calendar in sync: letter Due date = deadline and no
  // Start date (clears one set by earlier versions, so the Calendar is not cluttered);
  // deadline sub-task Start date = service date. Only differing values are written.
  let datesSynced = 0;
  for (const letterKey of [...new Set(tasks.map((d) => d.letterKey).filter(Boolean))]) {
    const d = tasks.find((x) => x.letterKey === letterKey);
    if (!d.receipt?.deadline) continue;
    const set = await syncTimelineDates(as, letterKey, { due: d.receipt.deadline, start: null });
    for (const t of tasks.filter((x) => x.letterKey === letterKey)) {
      if (t.receipt?.serviceDate) set.push(...(await syncTimelineDates(as, t.key, { start: t.receipt.serviceDate })));
    }
    if (set.length) datesSynced++;
  }

  // Repairs links in receipts saved with the API-gateway attachment URL (it does not
  // open in a browser): new site link in the receipt and a regenerated task
  // description. Idempotent: only receipts with a gateway URL are touched.
  let linksRepaired = 0;
  const site = await siteUrl(as);
  for (const d of await listDeadlines(as)) {
    const r = d.receipt;
    const bad = (u) => typeof u === 'string' && u.startsWith('https://api.atlassian.com');
    if (!r || !site || !(bad(r.attachment?.url) || bad(r.letterUrl) || (r.attachment?.id && !r.attachment.url))) continue;
    try {
      if (r.attachment) r.attachment.url = attachmentLink(site, r.attachment);
      if (r.letterIssueKey) r.letterUrl = `${site}/browse/${r.letterIssueKey}`;
      await setProperty(as, d.key, RECEIPT_PROPERTY, r);
      if (r.assignment && r.calculation && r.snippets) {
        await updateFields(as, d.key, { description: adf.doc(...receiptAdf(r, r.assignment)) });
      }
      linksRepaired++;
    } catch (err) {
      console.warn(`[links] ${d.key}: not repaired`, String(err?.message ?? err));
    }
  }

  // Jira priority follows the level, both up and down (e.g. In progress → lower).
  const priorities = await listPriorities(as).catch(() => []);
  let priorityUpdated = 0;
  const newPriority = {};
  for (const d of tasks) {
    if (!d.level) continue;
    const name = await applyPriority(as, d.key, d.level.key, d.priority, priorities);
    if (name) {
      priorityUpdated++;
      newPriority[d.key] = name;
    }
  }

  // Letters (parents on the Board) follow their most urgent open deadline task.
  const byLetter = new Map();
  for (const d of tasks) {
    if (!d.letterKey || !d.level) continue;
    const top = byLetter.get(d.letterKey);
    if (!top || d.level.rank > top.rank) byLetter.set(d.letterKey, d.level);
  }
  for (const [letterKey, level] of byLetter) {
    const letter = await getIssue(as, letterKey, 'priority').catch(() => null);
    if (!letter) continue;
    if (await applyPriority(as, letterKey, level.key, letter.fields?.priority?.name ?? null, priorities)) priorityUpdated++;
  }

  const sent = [];
  for (const d of tasks) {
    if (!shouldNotify(d.level, d.escalation)) continue;
    const staff = TEAM.staff.find((p) => p.key === d.staffKey);
    const keys = notifyFor(d.level, { assigneeKey: d.staffKey, deputyKey: staff?.deputy, partnerKey: partner?.key });
    const people = [];
    for (const k of keys) {
      const person = TEAM.staff.find((p) => p.key === k);
      const user = await jiraUserFor(k, as);
      if (user) people.push({ key: k, name: person?.name ?? k, accountId: user.accountId });
      // No Jira account for this person: the task's real Jira assignee is told instead
      // (others without an account are skipped, so every mention reaches someone real).
      else if (k === d.staffKey && d.jiraAssigneeId) people.push({ key: k, name: d.jiraAssignee, accountId: d.jiraAssigneeId });
    }
    if (!people.length && d.jiraAssigneeId) people.push({ key: null, name: d.jiraAssignee, accountId: d.jiraAssigneeId });
    const seen = new Set();
    for (let i = people.length - 1; i >= 0; i--) {
      if (seen.has(people[i].accountId)) people.splice(i, 1);
      else seen.add(people[i].accountId);
    }
    const mentions = people.flatMap((p) =>
      p.accountId ? [{ type: 'mention', attrs: { id: p.accountId, text: `@${p.name}` } }, ' '] : [`${p.name} `]
    );
    await addComment(
      as,
      d.key,
      adf.doc(
        adf.p(adf.strong(`Escalation: ${d.level.label}`), ` – deadline ${toPolishDate(d.deadline)}, status "${d.status}". `, ...mentions),
        d.basis ? adf.p(`Basis: ${d.basis}.`) : null,
        newPriority[d.key] ? adf.p(`Priority set to ${newPriority[d.key]}.`) : null,
        adf.p('Open the task to see the full receipt. Sent once per level by the Court Deadlines app.')
      )
    );
    const state = { level: d.level.key, rank: d.level.rank, label: d.level.label, at: new Date().toISOString(), notified: people.map((p) => p.name) };
    await setProperty(as, d.key, ESCALATION_PROPERTY, state);
    sent.push({ key: d.key, level: d.level.label, notified: state.notified });
  }
  console.log(`[escalation] checked ${tasks.length}, sent ${sent.length}`, JSON.stringify(sent));
  return { checked: tasks.length, sent, datesSynced, priorityUpdated, linksRepaired };
}

/**
 * Sets the Jira priority that matches the escalation level (PRIORITY_BY_LEVEL).
 * Only the priority field is touched, only when it differs, and only if the caller
 * may edit it on this issue (team-managed spaces sometimes hide it). Returns the
 * new priority name, or null if nothing changed. Never throws.
 */
async function applyPriority(as, key, levelKey, currentName, available) {
  try {
    const target = pickPriority(levelKey, available);
    if (!target || target.name === currentName) return null;
    const fields = await editableFields(as, key);
    if (!fields.priority) return null;
    await updateFields(as, key, { priority: { id: target.id } });
    return target.name;
  } catch (err) {
    console.warn(`[priority] ${key}: not changed`, String(err?.message ?? err));
    return null;
  }
}

/** Finds a staff member by key, name, first name or mapped Jira user name. */
export function findStaff(name) {
  const n = (name ?? '').toLowerCase().trim();
  if (!n) return null;
  return (
    TEAM.staff.find((s) => s.key === n || s.name.toLowerCase() === n || (s.jira_user ?? '').toLowerCase() === n) ??
    TEAM.staff.find((s) => s.name.toLowerCase().includes(n) || (s.jira_user ?? '').toLowerCase().includes(n)) ??
    null
  );
}

/** 'YYYY-MM-DD', 'DD.MM.YYYY' or 'DD.MM' (next such date) → 'YYYY-MM-DD', or null. */
export function parseUserDate(value, t0 = today(), { prefer = 'future' } = {}) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    try {
      return toIso(parseIso(v));
    } catch {
      return null;
    }
  }
  if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(v)) return fromPolishDate(v);
  const m = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(v);
  if (m) {
    const year = Number(t0.slice(0, 4));
    const d = fromPolishDate(`${m[1]}.${m[2]}.${year}`);
    if (prefer === 'past') return d && d <= t0 ? d : fromPolishDate(`${m[1]}.${m[2]}.${year - 1}`);
    if (d && d >= t0) return d;
    return fromPolishDate(`${m[1]}.${m[2]}.${year + 1}`);
  }
  return null;
}

/** Working days a lawyer needs after coming back before a deadline is safe with them again. */
export const HANDOVER_BUFFER_DAYS = 2;

/**
 * Hand-over of an absent person's open deadline tasks (Rovo action).
 * Only deadlines due before the person is back plus HANDOVER_BUFFER_DAYS working
 * days move (handOverWindow); later ones stay and are listed as `kept`.
 * Without `confirm` it only returns the plan (preview); with `confirm` it
 * reassigns each task, updates the receipt's assignment and comments on the task.
 * Everything runs asUser: Jira checks that the user may see and assign the tasks.
 */
export async function handOverDeadlines({ person, until, reason, confirm }) {
  const as = 'user';
  const staff = findStaff(person);
  if (!staff) return { error: `No staff member matches "${person}". Staff: ${TEAM.staff.map((s) => s.name).join(', ')}.` };
  const t0 = today();
  const to = until ? parseUserDate(until, t0) : null;
  if (until && !to) return { error: `"${until}" is not a date. Use DD.MM.YYYY or YYYY-MM-DD.` };
  if (to && to < t0) return { error: `${toPolishDate(to)} is in the past.` };
  const why = (reason ?? '').trim() || 'absent';
  const absence = { from: t0, to: to ?? '9999-12-31', reason: why, label: to ? `${why} until ${toPolishDate(to).slice(0, 5)}` : why };

  const staffUser = await jiraUserFor(staff.key, as);
  const open = (await listDeadlines(as)).filter(
    (d) => d.statusCategory !== 'done' && (d.staffKey === staff.key || (staffUser && d.jiraAssigneeId === staffUser.accountId))
  );
  const span = handOverWindow(open, absence, HANDOVER_BUFFER_DAYS);
  const kept = span.keep;
  if (!span.move.length) return { person: staff.name, absence, window: span, plan: [], kept, done: false };

  const load = {};
  for (const d of (await listDeadlines(as)).filter((x) => x.statusCategory !== 'done')) {
    if (d.staffKey) load[d.staffKey] = (load[d.staffKey] ?? 0) + 1;
  }
  const plan = handOverPlan({
    tasks: span.move.map((d) => ({ key: d.key, caseNumber: d.caseNumber, deadline: d.deadline })),
    personKey: staff.key,
    absence,
    today: t0,
    team: TEAM,
    load,
  }).map((p) => ({ ...p, task: open.find((d) => d.key === p.key) }));

  if (!confirm) return { person: staff.name, absence, window: span, plan, kept, done: false };

  const me = await myself(as);
  const results = [];
  for (const p of plan) {
    const user = p.to ? await jiraUserFor(p.to.key, as) : null;
    const accountId = user?.accountId ?? me.accountId;
    const jiraName = user?.displayName ?? me.displayName;
    const fallbackNote = user
      ? null
      : `${p.to?.name ?? 'The new person'} has no Jira account on this site – assigned to ${me.displayName}, who confirmed the hand-over.`;
    try {
      await assignIssue(as, p.key, accountId);
      const receipt = p.task.receipt;
      if (receipt) {
        const previous = receipt.assignment ?? null;
        receipt.assignment = {
          staffKey: p.to?.key ?? null,
          name: p.to?.name ?? null,
          rule: 'hand-over',
          reason: p.reason,
          jiraAccountId: accountId,
          jiraAssigneeName: jiraName,
          fallbackToConfirmer: !user,
          fallbackNote,
          handedOverBy: me.displayName,
          handedOverAt: new Date().toISOString(),
        };
        receipt.assignmentHistory = [...(receipt.assignmentHistory ?? []), previous].filter(Boolean);
        await setProperty(as, p.key, RECEIPT_PROPERTY, receipt);
      }
      await addComment(
        as,
        p.key,
        adf.doc(
          adf.p(adf.strong('Handed over: '), `${p.reason}. Deadline ${toPolishDate(p.task.deadline)} stays the same. `, { type: 'mention', attrs: { id: accountId, text: `@${jiraName}` } }),
          fallbackNote ? adf.p(fallbackNote) : null,
          adf.p(`Confirmed by ${me.displayName} in Rovo chat.`)
        )
      );
      results.push({ key: p.key, to: p.to?.name, jira: jiraName, ok: true });
    } catch (err) {
      console.error(`hand-over ${p.key} failed`, err);
      results.push({ key: p.key, to: p.to?.name, ok: false, error: String(err?.message ?? err) });
    }
  }
  return { person: staff.name, absence, window: span, plan, kept, done: true, results };
}

/** Receipt of the deadline(s) in a case, for Rovo "explain-deadline". */
export async function explainDeadline(as, caseNumber) {
  const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const all = await listDeadlines(as);
  const site = await siteUrl(as);
  return all
    .filter((d) => norm(d.caseNumber) === norm(caseNumber))
    .map((d) => ({ ...d, pdfUrl: d.receipt?.attachment ? attachmentLink(site, d.receipt.attachment) : null }));
}

/** Who covers for a person (deputy, absences), for Rovo "who-covers". */
export function whoCovers(name) {
  const n = (name ?? '').toLowerCase();
  const person = TEAM.staff.find((s) => s.name.toLowerCase().includes(n) || s.key === n);
  if (!person) return null;
  const deputy = TEAM.staff.find((s) => s.key === person.deputy) ?? null;
  const t0 = today();
  const current = (person.absences ?? []).find((a) => a.from <= t0 && t0 <= a.to) ?? null;
  return {
    person: person.name,
    absences: person.absences ?? [],
    absentToday: current,
    deputy: deputy?.name ?? null,
    matters: TEAM.matters.filter((m) => m.owner === person.key).map((m) => m.case_number),
  };
}

export { getProperty };

/**
 * "What if?" (Rovo what-if-deadline): the deadline for a hypothetical service date,
 * computed by the same deterministic calculator and rules. Nothing is changed.
 * The rule comes from the case's saved receipt (caseNumber) or from a letter type.
 */
export async function whatIfDeadline({ caseNumber, letterType, serviceDate, period }) {
  const start = parseUserDate(serviceDate, today(), { prefer: 'past' });
  if (!start) return { error: `"${serviceDate ?? ''}" is not a date. Use DD.MM.YYYY or YYYY-MM-DD.` };

  let rule = null;
  let source = null;
  if (caseNumber) {
    const rows = await explainDeadline('user', caseNumber);
    const r = rows.find((x) => x.receipt?.rule)?.receipt;
    if (!r) return { error: `No saved deadline for case "${caseNumber}". Give a letter type instead (e.g. "payment order").` };
    rule = { name: r.letterName, ...r.rule };
    source = `rule from the saved receipt of ${r.caseNumber}`;
  } else if (letterType) {
    const found = findRule(letterType);
    if (!found) return { error: `Unknown letter type "${letterType}". Known: ${RULES.map((x) => x.name).join('; ')}.` };
    rule = { name: found.name, action: found.action, legalBasis: found.legalBasis, periodSource: found.periodSource, period: found.period };
    source = 'rule from the rules table';
  } else {
    return { error: 'Give a case number or a letter type.' };
  }

  let p = rule.period;
  let periodNote = null;
  if (period) {
    const given = parsePeriod(period);
    if (!given) return { error: `"${period}" is not a period. Use e.g. "14 days", "2 weeks", "1 month".` };
    if (p && (p.amount !== given.amount || p.unit !== given.unit)) periodNote = `period ${given.amount} ${given.unit} used instead of ${p.amount} ${p.unit}`;
    p = given;
  }
  if (!p) return { error: `${rule.name}: the court sets the period in the letter. Give the period, e.g. "7 days".` };

  const calc = computeDeadline({ start, ...p });
  return { hypothetical: true, rule, source, period: p, periodNote, serviceDate: start, ...calc };
}

/**
 * "I filed it" (Rovo mark-filed): closes the open deadline task of a case (or a task
 * key) with a Done-category transition, comments when it was filed and how many
 * working days before the deadline, and records it in the receipt (receipt.filed).
 * asUser: Jira checks the user may transition the task. Escalation skips done tasks.
 */
export async function markFiled({ caseOrKey, filedOn, note }) {
  const as = 'user';
  const t0 = today();
  const on = filedOn ? parseUserDate(filedOn, t0, { prefer: 'past' }) : t0;
  if (!on) return { error: `"${filedOn}" is not a date. Use DD.MM.YYYY or YYYY-MM-DD.` };
  if (on > t0) return { error: `${toPolishDate(on)} is in the future. Record a filing only after it was filed.` };

  const ref = String(caseOrKey ?? '').trim();
  if (!ref) return { error: 'Give the case number (e.g. "I Nc 77/26") or the task key (e.g. LAW-3).' };
  const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const isKey = /^[A-Z][A-Z0-9_]+-\d+$/i.test(ref);
  const all = await listDeadlines(as);
  const matches = all.filter((d) => (isKey ? d.key === ref.toUpperCase() : norm(d.caseNumber) === norm(ref)));
  const open = matches.filter((d) => d.statusCategory !== 'done');
  if (!open.length) {
    return matches.length
      ? { error: `The deadline task for ${ref} (${matches.map((d) => d.key).join(', ')}) is already done.` }
      : { error: `No deadline task found for "${ref}".` };
  }
  if (open.length > 1) return { error: `${ref} has ${open.length} open deadline tasks (${open.map((d) => d.key).join(', ')}). Give the task key.` };
  const d = open[0];

  const transition = (await getTransitions(as, d.key)).find((t) => t.to?.statusCategory?.key === 'done');
  if (!transition) return { error: `${d.key} has no transition to a Done status that you may use.` };
  await doTransition(as, d.key, transition.id);

  const me = await myself(as);
  const late = on > d.deadline;
  const margin = workingDaysBetween(on, d.deadline);
  const when = late
    ? `${-margin} working day(s) AFTER the deadline!`
    : margin === 0
      ? 'on the deadline day'
      : `${margin} working day(s) before the deadline`;
  await addComment(
    as,
    d.key,
    adf.doc(
      adf.p(adf.strong(`Filed on ${toPolishDate(on)}`), ` (${when}) – confirmed by ${me.displayName}. Deadline was ${toPolishDate(d.deadline)}.`),
      note ? adf.p(`Note: ${note}`) : null
    )
  );
  if (d.receipt) {
    d.receipt.filed = { on, by: me.displayName, byAccountId: me.accountId, note: note ?? null, workingDaysBeforeDeadline: margin, late, at: new Date().toISOString() };
    await setProperty(as, d.key, RECEIPT_PROPERTY, d.receipt);
  }
  return { key: d.key, caseNumber: d.caseNumber, action: d.action, deadline: d.deadline, on, margin, late, status: transition.to?.name, by: me.displayName };
}

/**
 * "My day" (Rovo my-deadlines): the caller's open deadlines, most urgent first.
 * The caller is the logged-in user (asUser → /myself), never an input. Matched to
 * the firm's staff by the mapped Jira user name or their own name; tasks assigned
 * to the caller in Jira are included too.
 */
export async function myDeadlines() {
  const as = 'user';
  const me = await myself(as);
  const staff = TEAM.staff.find((s) => s.jira_user === me.displayName || s.name === me.displayName) ?? null;
  const rows = (await listDeadlines(as))
    .filter((d) => d.statusCategory !== 'done')
    .filter((d) => (staff && d.staffKey === staff.key) || d.jiraAssigneeId === me.accountId)
    .sort((a, b) => (b.level?.rank ?? 0) - (a.level?.rank ?? 0) || a.deadline.localeCompare(b.deadline));
  return { me: me.displayName, staff: staff?.name ?? null, rows, today: today() };
}

/**
 * Workload rebalance (Rovo rebalance-workload). Without `confirm`: preview of the
 * plan from rebalancePlan. With `confirm`: reassigns each moved task (asUser), records
 * the new person in the receipt (rule 'rebalance', history kept) and comments the reason.
 */
export async function rebalanceWorkload({ confirm }) {
  const as = 'user';
  const open = (await listDeadlines(as)).filter((d) => d.statusCategory !== 'done' && d.deadline);
  const plan = rebalancePlan({
    tasks: open.map((d) => ({ key: d.key, staffKey: d.staffKey, caseNumber: d.caseNumber, deadline: d.deadline })),
    today: today(),
    team: TEAM,
  });
  const moves = plan.moves.map((m) => ({ ...m, task: open.find((d) => d.key === m.key) }));
  if (!confirm || !moves.length) return { ...plan, moves, done: false };

  const me = await myself(as);
  const results = [];
  for (const m of moves) {
    const user = await jiraUserFor(m.to.key, as);
    const accountId = user?.accountId ?? me.accountId;
    const jiraName = user?.displayName ?? me.displayName;
    const fallbackNote = user ? null : `${m.to.name} has no Jira account on this site – assigned to ${me.displayName}, who confirmed the rebalance.`;
    try {
      await assignIssue(as, m.key, accountId);
      const receipt = m.task.receipt;
      if (receipt) {
        const previous = receipt.assignment ?? null;
        receipt.assignment = {
          staffKey: m.to.key,
          name: m.to.name,
          rule: 'rebalance',
          reason: m.reason,
          jiraAccountId: accountId,
          jiraAssigneeName: jiraName,
          fallbackToConfirmer: !user,
          fallbackNote,
          rebalancedBy: me.displayName,
          rebalancedAt: new Date().toISOString(),
        };
        receipt.assignmentHistory = [...(receipt.assignmentHistory ?? []), previous].filter(Boolean);
        await setProperty(as, m.key, RECEIPT_PROPERTY, receipt);
      }
      await addComment(
        as,
        m.key,
        adf.doc(
          adf.p(adf.strong('Workload rebalanced: '), `${m.reason}. Deadline ${toPolishDate(m.task.deadline)} stays the same. `, { type: 'mention', attrs: { id: accountId, text: `@${jiraName}` } }),
          fallbackNote ? adf.p(fallbackNote) : null,
          adf.p(`Confirmed by ${me.displayName} in Rovo chat.`)
        )
      );
      results.push({ key: m.key, to: m.to.name, jira: jiraName, ok: true });
    } catch (err) {
      console.error(`rebalance ${m.key} failed`, err);
      results.push({ key: m.key, to: m.to.name, ok: false, error: String(err?.message ?? err) });
    }
  }
  return { ...plan, moves, done: true, results };
}
