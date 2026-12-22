// Rovo agent actions (F10).
//
// Each export is the handler of one `action` module in manifest.yml. Rovo calls it
// with the inputs the agent extracted from the conversation. We never trust those
// inputs for authorisation: all Jira reads run asUser(), so the user only sees
// deadlines on issues they can open.
//
// The agent only retells what these actions return. Dates are never produced by
// the LLM: they come from the saved receipts (deterministic calculator).

import { toPolishDate } from '../domain/dates.js';
import { TEAM } from '../config/team.js';
import { explainDeadline, markFiled, myDeadlines, rebalanceWorkload, whatIfDeadline, handOverDeadlines, listDeadlines, today, whoCovers } from '../service.js';

/**
 * A person as the agent should write them: the firm's name plus the real Jira
 * account in brackets, so Rovo links the mention to an existing user
 * (e.g. "Ania Wiśniewska (Jira user: Ada Isadora)").
 */
function person(name, jiraName) {
  if (!name) return jiraName ?? 'unassigned';
  const mapped = jiraName ?? TEAM.staff.find((s) => s.name === name)?.jira_user ?? null;
  return mapped && mapped !== name ? `${name} (Jira user: ${mapped})` : name;
}

function line(d) {
  const level = d.level ? ` [${d.level.label}]` : '';
  return `${toPolishDate(d.deadline)} · ${d.caseNumber ?? '?'} · ${d.action ?? d.summary} · ${person(d.assignee, d.jiraAssignee)} · ${d.status}${level} · task ${d.key}`;
}

export async function getDeadlines(payload) {
  const days = Number(payload?.days) > 0 ? Math.min(Number(payload.days), 90) : 7;
  const person = (payload?.person ?? '').toLowerCase().trim();
  let rows = (await listDeadlines('user', { days })).filter((d) => d.statusCategory !== 'done');
  if (person) rows = rows.filter((d) => (d.assignee ?? '').toLowerCase().includes(person));
  if (!rows.length) return `No open court deadlines in the next ${days} days${person ? ` for ${payload.person}` : ''} (today is ${toPolishDate(today())}).`;
  return [
    `Today is ${toPolishDate(today())}. Open court deadlines in the next ${days} days (date · case · action · person · status [escalation] · task):`,
    ...rows.map(line),
  ].join('\n');
}

export async function explainDeadlineAction(payload) {
  const caseNumber = payload?.caseNumber ?? '';
  const rows = await explainDeadline('user', caseNumber);
  if (!rows.length) return `No confirmed deadline found for case "${caseNumber}". Check the case number (e.g. "I Nc 77/26").`;
  return rows
    .map((d) => {
      const r = d.receipt;
      if (!r) return `${line(d)}\n(no receipt saved)`;
      const s = r.snippets ?? {};
      return [
        `Deadline ${toPolishDate(r.deadline)} in ${r.caseNumber} (${r.letterName}), task ${d.key}.`,
        `1. Source: ${s.serviceDate ? `page ${s.serviceDate.page} of ${r.attachment?.filename ?? 'the letter'} says "${s.serviceDate.quote}"` : `service date ${r.source?.serviceDateSource}`}${s.period ? `; the letter says "${s.period.quote}"` : ''}.${d.pdfUrl ? ` Original PDF: ${d.pdfUrl}` : ''}`,
        `2. Rule: ${r.rule.action}, ${r.rule.period.amount} ${r.rule.period.unit} from service, ${r.rule.legalBasis}.`,
        `3. Calculation: ${r.calculation.steps.join('; ')}.`,
        `Assigned to ${person(r.assignment?.name, r.assignment?.jiraAssigneeName ?? d.jiraAssignee)}: ${r.assignment?.reason ?? ''}.`,
        `Confirmed by ${r.confirmedByName ?? 'a lawyer'} on ${(r.confirmedAt ?? '').slice(0, 10)}. Computed by rules, not by AI.`,
      ].join('\n');
    })
    .join('\n\n');
}

export async function whoCoversAction(payload) {
  const info = whoCovers(payload?.person);
  if (!info) return `No staff member matches "${payload?.person}".`;
  const away = info.absentToday ? `is absent today (${info.absentToday.label ?? info.absentToday.reason}, ${info.absentToday.from} to ${info.absentToday.to})` : 'is available today';
  return `${person(info.person)} ${away}. Deputy: ${info.deputy ? person(info.deputy) : 'none (the partner decides)'}. Matters owned: ${info.matters.join(', ') || 'none'}. New deadlines in their matters go to the deputy while they are absent.`;
}

export async function listEscalations() {
  const rows = (await listDeadlines('user')).filter((d) => d.statusCategory !== 'done' && d.level && d.level.rank >= 3);
  if (!rows.length) return `Nothing at risk today (${toPolishDate(today())}).`;
  rows.sort((a, b) => b.level.rank - a.level.rank || a.deadline.localeCompare(b.deadline));
  return [`At risk on ${toPolishDate(today())} (most urgent first):`, ...rows.map(line)].join('\n');
}

export async function handOverDeadlinesAction(payload) {
  const confirm = payload?.confirm === true || String(payload?.confirm).toLowerCase() === 'true';
  const r = await handOverDeadlines({ person: payload?.person, until: payload?.until, reason: payload?.reason, confirm });
  if (r.error) return r.error;
  const row = (d) => `${d.key} · ${d.caseNumber ?? '?'} · ${d.action ?? d.summary} · due ${toPolishDate(d.deadline)}`;
  const absenceWindow = `Absence window: ${r.window.summary}.`;
  const keptRows = r.kept.length
    ? [`Stays with ${person(r.person)} (due after they are back and have time to prepare):`, ...r.kept.map((d) => `${row(d)} → stays`)]
    : [];
  if (!r.plan.length) {
    return [
      r.kept.length
        ? `${person(r.person)} has no deadlines inside the absence window, so nothing needs to be handed over.`
        : `${person(r.person)} has no open court deadline tasks, so there is nothing to hand over.`,
      ...(r.kept.length ? [absenceWindow, ...keptRows] : []),
    ].join('\n');
  }
  const rows = r.plan.map((p) => `${row(p.task)} → ${p.to ? person(p.to.name) : 'nobody'} (${p.rule})`);
  if (!r.done) {
    return [
      `PREVIEW – nothing has been changed yet. ${person(r.person)} is ${r.absence.label}.`,
      absenceWindow,
      `Proposed hand-over of ${r.plan.length} open deadline task(s):`,
      ...rows,
      ...keptRows,
      'Deadlines stay the same; only the person changes. Ask the user to confirm; if they do, call hand-over-deadlines again with the same inputs and confirm=true.',
    ].join('\n');
  }
  const ok = r.results.filter((x) => x.ok);
  const failed = r.results.filter((x) => !x.ok);
  return [
    `DONE – ${ok.length} task(s) of ${person(r.person)} (${r.absence.label}) handed over:`,
    ...ok.map((x) => `${x.key} → ${person(x.to, x.jira)}`),
    ...(failed.length ? ['Not changed:', ...failed.map((x) => `${x.key}: ${x.error}`)] : []),
    ...keptRows,
    'Each task got a comment with the reason, and its receipt records the new person.',
  ].join('\n');
}

export async function whatIfDeadlineAction(payload) {
  const r = await whatIfDeadline({
    caseNumber: payload?.caseNumber,
    letterType: payload?.letterType,
    serviceDate: payload?.serviceDate,
    period: payload?.period,
  });
  if (r.error) return r.error;
  return [
    'HYPOTHETICAL – nothing was changed in Jira. Computed by the rules calculator.',
    `${r.rule.name}: ${r.rule.action}, ${r.period.amount} ${r.period.unit} from service, ${r.rule.legalBasis} (${r.source}${r.periodNote ? `; ${r.periodNote}` : ''}).`,
    `If served on ${toPolishDate(r.serviceDate)}, the deadline is ${toPolishDate(r.deadline)}.`,
    `Calculation: ${r.steps.join('; ')}.`,
  ].join('\n');
}

export async function markFiledAction(payload) {
  const r = await markFiled({ caseOrKey: payload?.caseNumber ?? payload?.taskKey, filedOn: payload?.filedOn, note: payload?.note });
  if (r.error) return r.error;
  const when = r.late ? `${-r.margin} working day(s) AFTER the deadline – please check` : r.margin === 0 ? 'on the deadline day' : `${r.margin} working day(s) before the deadline`;
  return `Recorded: ${r.key} (${r.caseNumber ?? '?'} · ${r.action ?? ''}) filed on ${toPolishDate(r.on)}, ${when} (${toPolishDate(r.deadline)}). Status set to "${r.status}"; a comment was added and the receipt records the filing. Escalation stops for this task.`;
}

export async function myDeadlinesAction() {
  const r = await myDeadlines();
  const who = r.staff ? person(r.staff, r.me) : r.me;
  if (!r.rows.length) return `${who} has no open court deadlines (today is ${toPolishDate(r.today)}).`;
  return [
    `Open court deadlines of ${who}, most urgent first (today ${toPolishDate(r.today)}):`,
    ...r.rows.map(
      (d) =>
        `${toPolishDate(d.deadline)} · ${d.caseNumber ?? '?'} · ${d.action ?? d.summary} · ${d.level?.workingDaysLeft ?? '?'} working day(s) left · ${d.level?.label ?? ''} · ${d.status} · task ${d.key}`
    ),
  ].join('\n');
}

export async function rebalanceWorkloadAction(payload) {
  const confirm = payload?.confirm === true || String(payload?.confirm).toLowerCase() === 'true';
  const r = await rebalanceWorkload({ confirm });
  const staffName = (k) => TEAM.staff.find((s) => s.key === k)?.name ?? k;
  const loads = Object.entries(r.loads).map(([k, n]) => `${person(staffName(k))}: ${n}`).join('; ');
  if (!r.moves.length) {
    return `Open deadlines in the next 14 days per available lawyer: ${loads} (average ${r.average.toFixed(1)}). ${
      r.overloaded.length ? 'Someone is busy, but no available lawyer in the same practice area can take over without becoming as busy.' : 'Nobody is overloaded – nothing to rebalance.'
    }`;
  }
  const rows = r.moves.map(
    (m) => `${m.key} · ${m.task.caseNumber ?? '?'} · ${m.task.action ?? m.task.summary} · due ${toPolishDate(m.task.deadline)}: ${person(m.from.name)} → ${person(m.to.name)}`
  );
  if (!r.done) {
    return [
      `PREVIEW – nothing has been changed yet. Open deadlines in the next 14 days: ${loads} (average ${r.average.toFixed(1)}).`,
      'Proposed moves (latest deadlines first; deadlines stay the same, only the person changes):',
      ...rows,
      'Ask the user to confirm; if they do, call rebalance-workload again with confirm=true.',
    ].join('\n');
  }
  const ok = r.results.filter((x) => x.ok);
  const failed = r.results.filter((x) => !x.ok);
  return [
    `DONE – ${ok.length} task(s) moved:`,
    ...ok.map((x) => `${x.key} → ${person(x.to, x.jira)}`),
    ...(failed.length ? ['Not changed:', ...failed.map((x) => `${x.key}: ${x.error}`)] : []),
    'Each task got a comment with the reason, and its receipt records the new person.',
  ].join('\n');
}
