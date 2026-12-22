// F2 filter trigger: runs when an issue is created (e.g. by the JSM email channel)
// or when a PDF is attached later. Classifies it as court letter / correspondence /
// spam, labels it and explains why in a comment. Court letters get the analysis
// summary and land in "deadline-to-confirm" or, if something is missing,
// "agent-review" with one precise question. The deadline is never confirmed here:
// a lawyer does that in the issue panel.
//
// There is no user in a trigger, so the app acts as itself (asApp).

import { basisLine } from '../domain/analyze.js';
import { assignTask } from '../domain/assign.js';
import { toPolishDate } from '../domain/dates.js';
import { classifyMail } from '../domain/filter.js';
import { TEAM } from '../config/team.js';
import { adf, addComment, adfToText, deleteComment, getIssue, getProperty, listComments, setProperty, updateLabels } from '../jira.js';
import { ANALYSIS_PROPERTY, LABELS, analyzePdfs, today } from '../service.js';

const FILTER_PROPERTY = 'letter-filter';
const FILTER_COMMENT_PREFIXES = ['Filtered as spam', 'Correspondence, not a court letter'];

/**
 * Removes the app's earlier "spam / correspondence" comment once the issue turns out
 * to be a court letter, so the issue does not show two contradicting verdicts.
 * Uses the comment id saved in the `letter-filter` property; falls back to finding
 * the app's own comment by its opening words.
 */
async function removeFilterComment(key) {
  const saved = await getProperty('app', key, FILTER_PROPERTY).catch(() => null);
  const ids = saved?.commentId ? [saved.commentId] : [];
  if (!ids.length) {
    const comments = await listComments('app', key).catch(() => []);
    for (const c of comments) {
      const text = adfToText(c.body).trim();
      if (c.author?.accountType === 'app' && FILTER_COMMENT_PREFIXES.some((p) => text.startsWith(p))) ids.push(c.id);
    }
  }
  for (const id of ids) {
    await deleteComment('app', key, id).catch((e) => console.warn(`[filter] ${key}: could not delete comment ${id}`, e));
  }
  await setProperty('app', key, FILTER_PROPERTY, { class: 'court_letter', reclassifiedFrom: saved?.class ?? null, at: new Date().toISOString() });
}

export async function onIssueEvent(event) {
  const key = event?.issue?.key;
  if (!key) return;

  // On updates, only react to a newly added attachment.
  const isUpdate = event.eventType === 'avi:jira:updated:issue';
  if (isUpdate) {
    const items = event.changelog?.items ?? [];
    if (!items.some((i) => i.field === 'Attachment' && i.to)) return;
  }

  const issue = await getIssue('app', key);
  if (issue.fields.issuetype?.subtask) return; // our own deadline tasks
  const labels = issue.fields.labels ?? [];
  if (labels.includes(LABELS.letter) || labels.includes(LABELS.deadline)) return; // already a letter
  // Already filtered as spam / correspondence: a PDF added later may still be a
  // court letter (e.g. an issue created by hand, the letter attached afterwards).
  const filteredAs = labels.find((l) => l === LABELS.spam || l === LABELS.correspondence);
  if (filteredAs && !isUpdate) return;

  const { all } = await analyzePdfs('app', issue);
  const mail = {
    from: issue.fields.reporter?.emailAddress ?? '',
    subject: issue.fields.summary ?? '',
    body: adfToText(issue.fields.description),
    attachments: all.map((r) => ({ filename: r.attachment.filename, analysis: r.analysis })),
  };
  const verdict = classifyMail(mail, TEAM.trusted_senders);
  console.log(`[filter] ${key}: ${verdict.class} (${verdict.reasons.join('; ')})`);

  if (verdict.class === 'spam' || verdict.class === 'correspondence') {
    if (filteredAs) return; // still not a letter: nothing new to say
    const label = verdict.class === 'spam' ? LABELS.spam : LABELS.correspondence;
    await updateLabels('app', key, { add: [label] });
    const comment = await addComment(
      'app',
      key,
      adf.doc(
        adf.p(adf.strong(verdict.class === 'spam' ? 'Filtered as spam / noise. ' : 'Correspondence, not a court letter. '), 'Why:'),
        adf.list(verdict.reasons),
        adf.p('Wrong? Remove the label ', adf.code(label), ' and open the "Court letter" panel to process it as a letter.')
      )
    );
    await setProperty('app', key, FILTER_PROPERTY, { class: verdict.class, commentId: comment?.id ?? null, at: new Date().toISOString() });
    return;
  }

  // Court letter: pick the best PDF analysis and record what was found.
  const best =
    all.find((r) => r.analysis?.status === 'ready') ?? all.find((r) => r.analysis?.letterType) ?? all.find((r) => r.analysis);
  const a = best?.analysis;
  const ready = a?.status === 'ready';
  const summary = {
    status: a?.status ?? 'no_pdf',
    caseNumber: a?.caseNumber ?? null,
    letterName: a?.letterName ?? null,
    serviceDate: a?.serviceDate ?? null,
    deadline: a?.deadline ?? null,
    basis: a ? basisLine(a) : null,
    question: a?.question ?? null,
    attachment: best?.attachment?.filename ?? null,
    analysedAt: new Date().toISOString(),
  };
  if (ready) {
    const who = assignTask({ caseNumber: a.caseNumber, deadline: a.deadline, today: today(), team: TEAM });
    summary.proposedAssignee = who.person?.name ?? null;
    summary.assignmentReason = who.reason;
  }
  if (filteredAs) await removeFilterComment(key);
  await setProperty('app', key, ANALYSIS_PROPERTY, summary);
  await updateLabels('app', key, {
    add: [LABELS.letter, ready ? LABELS.toConfirm : LABELS.agentReview],
    remove: filteredAs ? [filteredAs] : [],
  });

  const found = [
    a?.letterName && `Letter: ${a.letterName}`,
    a?.caseNumber && `Case: ${a.caseNumber}`,
    a?.court && `Court: ${a.court}`,
    a?.serviceDate && `Served: ${toPolishDate(a.serviceDate)} ("${a.evidence.serviceDate.quote}")`,
  ].filter(Boolean);
  await addComment(
    'app',
    key,
    adf.doc(
      adf.p(adf.strong('Court letter recognised. '), verdict.reasons.join('; ')),
      found.length ? adf.list(found) : null,
      ready
        ? adf.p(
            adf.strong(`Proposed deadline ${toPolishDate(a.deadline)}`),
            ` – ${summary.basis}. Proposed: ${summary.proposedAssignee ?? 'partner'} (${summary.assignmentReason}). ` +
              'Open the "Court letter" panel to check the receipt and confirm.'
          )
        : adf.p(adf.strong('Needs a human answer: '), a?.question ?? 'No readable PDF. Enter the letter details by hand.')
    )
  );
}
