// Letter recognition with evidence (F4 + F16).
//
// Every value we extract carries its source: the exact quote from the letter,
// its character offsets in the (whitespace-collapsed) text, and the page.
// Values are found by deterministic patterns, so each quote is in the text by
// construction. Values that come from elsewhere (the intake agent, a person)
// go through `locateQuote`: if the quote is not in the letter, the value is
// rejected. No quote = no deadline.

import { fromPolishDate } from './dates.js';
import { RULES } from './rules.js';

/** Collapses all whitespace (line breaks from the PDF layout) to single spaces. */
export function normalizeText(text) {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Joins page texts into one normalised string and remembers where each page starts,
 * so an offset can be turned back into a page number.
 */
export function buildDocument(pages) {
  const parts = [];
  const pageStarts = [];
  let offset = 0;
  for (const page of pages) {
    const norm = normalizeText(page);
    pageStarts.push(offset);
    parts.push(norm);
    offset += norm.length + 1; // +1 for the joining space
  }
  return { text: parts.join(' '), pageStarts, rawPages: pages };
}

function pageOf(doc, offset) {
  let page = 1;
  doc.pageStarts.forEach((start, i) => {
    if (offset >= start) page = i + 1;
  });
  return page;
}

function evidence(doc, start, quote) {
  return { quote, start, end: start + quote.length, page: pageOf(doc, start) };
}

/**
 * Finds a quote in the document, ignoring differences in whitespace.
 * Returns evidence or null (= the value must be rejected).
 */
export function locateQuote(doc, quote) {
  const q = normalizeText(quote);
  if (!q) return null;
  const at = doc.text.indexOf(q);
  return at < 0 ? null : evidence(doc, at, q);
}

// --- individual fields ----------------------------------------------------

// Polish case numbers ("sygnatura akt"): division in Roman numerals, repertory,
// number / two-digit year, e.g. "I Nc 77/26", "V GNc 310/26", "X GC 45/26".
const CASE_NO = String.raw`[IVXL]{1,6}\s[A-Z][A-Za-z]{0,4}\s\d{1,6}\/\d{2}`;
const CASE_LABELLED = new RegExp(String.raw`(?:Sygn\.\s?akt|Sygnatura|Case\s(?:no\.?|number))\s?:?\s?(${CASE_NO})`, 'i');
const CASE_ANY = new RegExp(String.raw`(?<![A-Za-z])(${CASE_NO})(?![\dA-Za-z])`);

export function findCaseNumber(doc) {
  const m = CASE_LABELLED.exec(doc.text) ?? CASE_ANY.exec(doc.text);
  if (!m) return null;
  const value = m[1];
  return { value, ...evidence(doc, m.index + m[0].indexOf(value), value) };
}

/** Repertory code of a case number ("I Nc 77/26" → "Nc"). */
export function repertoryOf(caseNumber) {
  return caseNumber?.split(' ')[1] ?? null;
}

// Service stamp: "DORĘCZONO 10.12.2026", "SERVED 10.12.2026", "Data doręczenia: …".
const SERVICE = /(?:DORĘCZONO(?:\s+DNIA)?|DATA\s+DORĘCZENIA|SERVED(?:\s+ON)?|DATE\s+OF\s+SERVICE)\s*:?\s*(\d{1,2}\.\d{1,2}\.\d{4})/i;

export function findServiceDate(doc) {
  const m = SERVICE.exec(doc.text);
  if (!m) return null;
  const value = fromPolishDate(m[1]);
  if (!value) return null;
  return { value, ...evidence(doc, m.index, m[0]) };
}

const NUMBER_WORDS = {
  jednego: 1, jeden: 1, one: 1, a: 1,
  dwóch: 2, dwu: 2, dwa: 2, two: 2,
  trzech: 3, trzy: 3, three: 3,
  czterech: 4, four: 4,
  pięciu: 5, five: 5,
  sześciu: 6, six: 6,
  siedmiu: 7, seven: 7,
  czternastu: 14, fourteen: 14,
  trzydziestu: 30, thirty: 30,
};

const UNITS = [
  [/^(dni|dnia|days?)$/i, 'days'],
  [/^(tygodni|tygodnia|tygodnie|weeks?)$/i, 'weeks'],
  [/^(miesięcy|miesiąca|miesiące|months?)$/i, 'months'],
];

// "w terminie dwóch tygodni od dnia doręczenia", "w terminie tygodnia od dnia",
// "within 7 days from the date of service".
const PERIOD =
  /(?:w\s+terminie|within)\s+(?:([0-9]{1,3}|[a-ząćęłńóśźż]+)\s+)?(dni|dnia|tygodni|tygodnia|tygodnie|miesięcy|miesiąca|miesiące|days?|weeks?|months?)(?=[\s.,;)]|$)(\s+(?:od\s+dnia\s+doręczenia|from\s+the\s+date\s+of\s+service))?/i;

export function findPeriod(doc) {
  const m = PERIOD.exec(doc.text);
  if (!m) return null;
  const unit = UNITS.find(([re]) => re.test(m[2]))?.[1];
  let amount = 1; // "w terminie tygodnia" = one week
  if (m[1]) amount = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1].toLowerCase()];
  if (!unit || !amount) return null;
  return {
    value: { amount, unit },
    fromService: Boolean(m[3]),
    ...evidence(doc, m.index, m[0]),
  };
}

export function findLetterType(doc) {
  for (const rule of RULES) {
    for (const re of rule.patterns) {
      const m = re.exec(doc.text);
      if (m) return { value: rule.letterType, rule, ...evidence(doc, m.index, m[0]) };
    }
  }
  return null;
}

// Court name: the line naming the court, plus the division on the next line.
const COURT_LINE = /^(Sąd\s+(Rejonowy|Okręgowy|Apelacyjny|Najwyższy)|(District|Regional|Appeal|Supreme)\s+Court|Court\s+of\s+Appeal)\b/i;
const DIVISION_LINE = /(Wydział|Division)/i;

export function findCourt(doc) {
  for (const page of doc.rawPages) {
    const lines = page.split('\n').map((l) => l.trim());
    const i = lines.findIndex((l) => COURT_LINE.test(l));
    if (i < 0) continue;
    const parts = [lines[i]];
    if (DIVISION_LINE.test(lines[i + 1] ?? '')) parts.push(lines[i + 1]);
    const ev = locateQuote(doc, parts.join(' '));
    if (ev) return { value: parts.join(', '), ...ev };
  }
  return null;
}

/**
 * Recognises a court letter.
 * @param {string[]} pages text of each PDF page
 */
export function recognizeLetter(pages) {
  const doc = buildDocument(pages);
  return {
    doc,
    caseNumber: findCaseNumber(doc),
    letterType: findLetterType(doc),
    serviceDate: findServiceDate(doc),
    period: findPeriod(doc),
    court: findCourt(doc),
  };
}
