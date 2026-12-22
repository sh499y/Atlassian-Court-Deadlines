// From letter text to a deadline with its receipt.
//
// status:
//   'ready'              – everything found, deadline computed; waits for a lawyer's confirmation
//   'needs_service_date' – no service date in the letter: we ask, we do not guess
//   'needs_period'       – the court sets the period in the letter and we could not read it
//   'unknown_type'       – a case number but no rule for this letter type: deadline set by hand
//   'not_a_letter'       – neither a case number nor a known letter type
//   'no_text'            – empty text (a scan without a text layer): manual entry

import { computeDeadline } from './calculator.js';
import { recognizeLetter } from './recognize.js';

const QUESTIONS = {
  needs_service_date:
    'The letter has no service date (no "DORĘCZONO" / "SERVED" stamp). When was it served? The deadline cannot be computed without it.',
  needs_period:
    'The court sets the period in this letter, but it could not be read. How many days does the letter give?',
  unknown_type:
    'This letter type has no deadline rule. Which action and period apply? Set the deadline by hand.',
  not_a_letter: 'No case number and no known court letter type were found. Is this a court letter?',
  no_text: 'The PDF has no text layer (probably a scan). Enter the letter details by hand.',
};

function stripDoc(r) {
  if (!r) return null;
  const { rule, ...rest } = r; // the rule object is reported separately
  return rest;
}

/**
 * @param {string[]} pages text of each PDF page
 * @param {{ serviceDateOverride?: {value: string, by: string} }} [options]
 *   serviceDateOverride: a date entered by a person (the "Enter date" button); it is
 *   recorded in the receipt as entered by that person, not as read from the letter.
 */
export function analyzeLetter(pages, options = {}) {
  const r = recognizeLetter(pages);
  const base = {
    caseNumber: r.caseNumber?.value ?? null,
    court: r.court?.value ?? null,
    letterType: r.letterType?.value ?? null,
    letterName: r.letterType?.rule.name ?? null,
    evidence: {
      caseNumber: stripDoc(r.caseNumber),
      letterType: stripDoc(r.letterType),
      serviceDate: stripDoc(r.serviceDate),
      period: stripDoc(r.period),
      court: stripDoc(r.court),
    },
    text: r.doc.text,
  };

  const done = (status, extra = {}) => ({
    status,
    question: QUESTIONS[status] ?? null,
    ...base,
    ...extra,
  });

  if (!r.doc.text) return done('no_text');
  if (!r.letterType) return done(r.caseNumber ? 'unknown_type' : 'not_a_letter');

  const rule = r.letterType.rule;
  const ruleInfo = {
    action: rule.action,
    legalBasis: rule.legalBasis,
    periodSource: rule.periodSource,
    period: rule.period,
  };

  let period = rule.period;
  let periodNote = null;
  if (rule.periodSource === 'letter') {
    if (!r.period) return done('needs_period', { rule: ruleInfo });
    period = r.period.value;
  } else if (r.period) {
    const same = r.period.value.amount === period.amount && r.period.value.unit === period.unit;
    periodNote = same
      ? 'The letter states the same period as the code.'
      : `The letter states ${r.period.value.amount} ${r.period.value.unit}; the code says ${period.amount} ${period.unit}. Check before confirming.`;
  }

  let start = r.serviceDate?.value ?? null;
  let startSource = r.serviceDate ? 'letter' : null;
  if (options.serviceDateOverride?.value) {
    start = options.serviceDateOverride.value;
    startSource = `entered by ${options.serviceDateOverride.by ?? 'a user'}`;
  }
  if (!start) return done('needs_service_date', { rule: ruleInfo });

  const calc = computeDeadline({ start, ...period });
  return done('ready', {
    rule: { ...ruleInfo, period, periodNote },
    serviceDate: start,
    serviceDateSource: startSource,
    deadline: calc.deadline,
    calculation: calc,
  });
}

/**
 * The receipt saved with the deadline task (issue property `deadline-receipt`).
 * A snapshot: it does not change if the rules are edited later.
 */
export function buildReceipt(analysis, { letterIssueKey, attachment, confirmedBy, confirmedAt }) {
  const ev = analysis.evidence;
  return {
    version: 1,
    computedBy: 'rules (deterministic calculator, no AI)',
    letterIssueKey,
    attachment: attachment ?? null,
    caseNumber: analysis.caseNumber,
    court: analysis.court,
    letterType: analysis.letterType,
    letterName: analysis.letterName,
    serviceDate: analysis.serviceDate,
    serviceDateSource: analysis.serviceDateSource,
    source: {
      serviceDate: ev.serviceDate,
      serviceDateSource: analysis.serviceDateSource,
      letterType: ev.letterType,
      period: ev.period,
      caseNumber: ev.caseNumber,
    },
    rule: analysis.rule,
    calculation: analysis.calculation,
    deadline: analysis.deadline,
    confirmedBy: confirmedBy ?? null,
    confirmedAt: confirmedAt ?? null,
  };
}

/** One-line basis, e.g. "2 weeks from service 10.12.2026, art. 505 KPC; moved from 24.12 (Christmas Eve) to 28.12". */
export function basisLine(analysis) {
  const { rule, calculation, serviceDate } = analysis;
  if (!rule || !calculation) return null;
  const p = rule.period;
  const fmt = (iso) => iso.split('-').reverse().join('.');
  let line = `${rule.action}: ${p.amount} ${p.amount === 1 ? p.unit.replace(/s$/, '') : p.unit} from service ${fmt(serviceDate)}, ${rule.legalBasis}`;
  if (calculation.shifts.length) {
    const first = calculation.shifts[0];
    line += `; moved from ${fmt(first.date)} (${first.reason}) to ${fmt(calculation.deadline)}`;
  }
  return line;
}
