// Inbox filter (F2): court letter / correspondence / spam.
//
// Deterministic and explainable: every decision comes with the reasons that led
// to it, so a wrongly filtered email can be understood and restored with one click.
//
// Order:
//   1. a PDF attachment that reads as a court letter (known letter type, or a case
//      number with a court name)                                → court_letter
//   2. a sender on the trusted list with kind "court" and a PDF   → court_letter
//   3. spam / noise signals (newsletter, ads, phishing, lottery,
//      courier, auto-reply, utility invoice), sender not trusted  → spam
//   4. anything else written by a person                          → correspondence

const SPAM_SIGNALS = [
  [/newsletter|subskrypcj|unsubscribe|zrezygnować z subskrypcji/i, 'newsletter'],
  [/webinar|zniżk|rabat|early bird|register now|save \d+%|\d+% (off|zniżki)|ostatnie miejsca|zapisz się|tickets?/i, 'advertising'],
  [/zweryfikuj konto|podaj hasło|verify your account|password|skrzynka (jest pełna|przekroczyła)/i, 'phishing'],
  [/wygrałeś|wygrana|loteri|nagrod|you('ve| have) won|dane karty płatniczej|card details/i, 'lottery / scam'],
  [/paczka|kurier|przesyłka nr|parcel|delivery notification/i, 'courier notification'],
  [/automatyczna odpowiedź|poza biurem|out of office|auto-?reply/i, 'auto-reply'],
  [/\be-?faktura\b|faktur[ęa] za (energię|gaz|wodę|prąd)|utility invoice/i, 'utility invoice'],
  [/you('re| are) invited|conference|summit|konferencj/i, 'event invitation'],
];

const BULK_SENDER = /^(news|newsletter|promo|marketing|noreply|no-reply|powiadomienia|notifications?|invite|e-faktura)@/i;

/** Glob-like match of a sender against a trusted pattern ("*@court.example"). */
export function senderMatches(sender, pattern) {
  const re = new RegExp('^' + pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');
  return re.test(sender);
}

export function trustedKind(sender, trustedSenders = []) {
  return trustedSenders.find((t) => senderMatches(sender ?? '', t.pattern))?.kind ?? null;
}

/**
 * @param {object} mail
 * @param {string} mail.from      sender email address
 * @param {string} mail.subject
 * @param {string} mail.body
 * @param {{ filename: string, analysis?: object }[]} mail.attachments  PDF analyses from analyzeLetter
 * @param {{ pattern: string, kind: string }[]} trustedSenders
 * @returns {{ class: 'court_letter'|'correspondence'|'spam', reasons: string[] }}
 */
export function classifyMail(mail, trustedSenders = []) {
  const reasons = [];
  const kind = trustedKind(mail.from, trustedSenders);
  const pdfs = (mail.attachments ?? []).filter((a) => /\.pdf$/i.test(a.filename));

  for (const a of pdfs) {
    const an = a.analysis;
    if (!an) continue;
    if (an.letterType) {
      reasons.push(`${a.filename}: ${an.letterName}${an.caseNumber ? `, case ${an.caseNumber}` : ''}`);
      return { class: 'court_letter', reasons };
    }
    if (an.caseNumber && an.court) {
      reasons.push(`${a.filename}: case ${an.caseNumber} from ${an.court}`);
      return { class: 'court_letter', reasons };
    }
  }
  if (kind === 'court' && pdfs.length) {
    reasons.push(`sender ${mail.from} is a trusted court address and the email has a PDF`);
    return { class: 'court_letter', reasons };
  }

  const haystack = `${mail.subject ?? ''}\n${mail.body ?? ''}`;
  const spam = SPAM_SIGNALS.filter(([re]) => re.test(haystack)).map(([, label]) => label);
  if (BULK_SENDER.test(mail.from ?? '')) spam.push('bulk sender address');

  if (kind) {
    reasons.push(`sender is on the trusted list (${kind})`);
    return { class: 'correspondence', reasons };
  }
  if (spam.length) {
    reasons.push(...spam.map((s) => `looks like: ${s}`));
    return { class: 'spam', reasons };
  }
  reasons.push('written by a person, no court letter attached');
  return { class: 'correspondence', reasons };
}
