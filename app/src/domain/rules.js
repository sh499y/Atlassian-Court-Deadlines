// Deadline rules table.
//
// Each rule says how to recognise a letter type (title patterns, PL and EN),
// what the recipient must do, the period, and the legal basis.
// periodSource:
//   'statute' – the period is fixed by the code of civil procedure; the period
//               printed in the letter (if any) is shown as a cross-check;
//   'letter'  – the court sets the period in the letter; it must be read from it,
//               otherwise we ask instead of guessing.
//
// Patterns run on whitespace-collapsed text (see recognize.js), so a title split
// over two lines still matches.

export const RULES = [
  {
    letterType: 'payment_order_summary',
    name: 'Payment order (summary proceedings)',
    patterns: [/NAKAZ ZAPŁATY\s+W POSTĘPOWANIU UPOMINAWCZYM/i, /PAYMENT ORDER\s+IN SUMMARY/i],
    action: 'statement of opposition (sprzeciw)',
    period: { amount: 2, unit: 'weeks' },
    periodSource: 'statute',
    legalBasis: 'art. 505 KPC',
  },
  {
    letterType: 'payment_order_writ',
    name: 'Payment order (writ proceedings)',
    patterns: [/NAKAZ ZAPŁATY\s+W POSTĘPOWANIU NAKAZOWYM/i, /PAYMENT ORDER\s+IN ORDER-FOR-PAYMENT/i],
    action: 'objections (zarzuty)',
    period: { amount: 2, unit: 'weeks' },
    periodSource: 'statute',
    legalBasis: 'art. 493 KPC',
  },
  {
    letterType: 'default_judgment',
    name: 'Default judgment',
    patterns: [/WYROK\s+ZAOCZNY/i, /DEFAULT\s+JUDGMENT/i],
    action: 'statement of opposition (sprzeciw)',
    period: { amount: 2, unit: 'weeks' },
    periodSource: 'statute',
    legalBasis: 'art. 344 KPC',
  },
  {
    letterType: 'judgment_with_reasons',
    name: 'Judgment with written reasons',
    patterns: [/ODPIS WYROKU\s+WRAZ Z UZASADNIENIEM/i, /COPY OF THE JUDGMENT\s+WITH WRITTEN REASONS/i],
    action: 'appeal (apelacja)',
    period: { amount: 2, unit: 'weeks' },
    periodSource: 'statute',
    legalBasis: 'art. 369 KPC',
  },
  {
    letterType: 'decision_with_reasons',
    name: 'Decision with written reasons',
    patterns: [/POSTANOWIENIE\s+WRAZ Z UZASADNIENIEM/i, /DECISION\s+WITH WRITTEN REASONS/i],
    action: 'complaint (zażalenie)',
    period: { amount: 1, unit: 'weeks' },
    periodSource: 'statute',
    legalBasis: 'art. 394 KPC',
  },
  {
    letterType: 'summons_remedy_defects',
    name: 'Summons to remedy formal defects',
    patterns: [/WEZWANIE\s+DO USUNIĘCIA BRAKÓW FORMALNYCH/i, /SUMMONS\s+TO REMEDY FORMAL DEFECTS/i],
    action: 'remedy formal defects',
    period: null,
    periodSource: 'letter',
    legalBasis: 'art. 130 KPC',
  },
  {
    letterType: 'summons_pay_court_fee',
    name: 'Summons to pay the court fee',
    patterns: [/WEZWANIE\s+DO UISZCZENIA OPŁATY(?:\s+SĄDOWEJ)?/i, /SUMMONS\s+TO PAY THE COURT FEE/i],
    action: 'pay the court fee',
    period: null,
    periodSource: 'letter',
    legalBasis: 'art. 130 KPC',
  },
  {
    letterType: 'order_statement_of_defence',
    name: 'Order to file a statement of defence',
    patterns: [
      /ZOBOWIĄZANIE\s+DO ZŁOŻENIA ODPOWIEDZI NA POZEW/i,
      /ORDER\s+TO FILE A STATEMENT OF DEFENCE/i,
    ],
    action: 'statement of defence',
    period: null,
    periodSource: 'letter',
    legalBasis: 'art. 205(3) KPC',
  },
];

export function ruleFor(letterType) {
  return RULES.find((r) => r.letterType === letterType) ?? null;
}

/**
 * A rule from words a user types ("payment order", "appeal", "judgment_with_reasons").
 * Matches the letter type key, the letter name or the action, ignoring case.
 */
export function findRule(text) {
  const t = String(text ?? '').toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (!t) return null;
  const norm = (s) => s.toLowerCase().replace(/[_-]+/g, ' ');
  return (
    RULES.find((r) => norm(r.letterType) === t) ??
    RULES.find((r) => norm(r.name).includes(t) || norm(r.action).includes(t)) ??
    RULES.find((r) => t.split(/\s+/).every((w) => `${norm(r.letterType)} ${norm(r.name)} ${norm(r.action)}`.includes(w))) ??
    null
  );
}

/** "14 days", "2 weeks", "1 month", "7" (days), "dwa tygodnie" is not supported → null. */
export function parsePeriod(text) {
  const m = /^\s*(\d{1,3})\s*(d|day|days|dni|w|week|weeks|tyg|tygodnie|tygodni|m|month|months|miesiąc|miesiące|miesięcy)?\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const amount = Number(m[1]);
  if (!amount) return null;
  const u = (m[2] ?? 'days').toLowerCase();
  const unit = /^(w|week|tyg)/.test(u) ? 'weeks' : /^(m|month|mies)/.test(u) ? 'months' : 'days';
  return { amount, unit };
}
