// End-to-end on the real sample PDFs: pdf.js text → recognition → rule → deadline → receipt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pdfPages } from '../src/domain/pdftext.js';
import { analyzeLetter, basisLine, buildReceipt } from '../src/domain/analyze.js';
import { buildDocument, locateQuote } from '../src/domain/recognize.js';

const root = new URL('../../samples/court/', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('expected_answers.json', root)));

async function pagesOf(rel) {
  return (await pdfPages(new Uint8Array(readFileSync(new URL(rel, root))))).pages;
}

for (const lang of ['pl', 'en']) {
  for (const l of expected.letters) {
    test(`${lang}/${l.id}`, async () => {
      const a = analyzeLetter(await pagesOf(l.files[lang]));
      assert.equal(a.letterType, l.letter_type);
      assert.equal(a.caseNumber, l.case_number);
      assert.equal(a.court, l.court[lang]);
      assert.equal(a.rule.legalBasis, l.legal_basis);

      // Every piece of evidence is really in the letter text at the stored offsets.
      for (const [field, ev] of Object.entries(a.evidence)) {
        if (!ev) continue;
        assert.equal(a.text.slice(ev.start, ev.end), ev.quote, `${field} quote at its offsets`);
        assert.equal(ev.page, 1);
      }
      assert.equal(a.evidence.period?.quote, l.period_quote[lang]);

      if (l.service_date) {
        assert.equal(a.status, 'ready');
        assert.equal(a.serviceDate, l.service_date);
        assert.equal(a.evidence.serviceDate.quote, l.service_quote[lang]);
        assert.equal(a.deadline, l.deadline);
        assert.deepEqual(a.rule.period, l.period);
      } else {
        // No stamp: the app asks instead of guessing.
        assert.equal(a.status, 'needs_service_date');
        assert.equal(a.deadline, undefined);
        assert.match(a.question, /service date/);
      }
    });
  }
}

test('a service date entered by a person is recorded as such in the receipt', async () => {
  const a = analyzeLetter(await pagesOf('pl/08_fee_summons_no_service_date.pdf'), {
    serviceDateOverride: { value: '2026-12-16', by: 'Kasia Nowak' },
  });
  assert.equal(a.status, 'ready');
  assert.equal(a.deadline, '2026-12-23');
  assert.equal(a.serviceDateSource, 'entered by Kasia Nowak');
  const receipt = buildReceipt(a, { letterIssueKey: 'LAW-8', confirmedBy: 'acc-1', confirmedAt: '2026-12-16T10:00:00Z' });
  assert.equal(receipt.source.serviceDate, null);
  assert.equal(receipt.source.serviceDateSource, 'entered by Kasia Nowak');
  assert.match(receipt.computedBy, /no AI/);
});

test('basis line for the demo letter names the rule and the holiday shift', async () => {
  const a = analyzeLetter(await pagesOf('pl/01_payment_order_summary.pdf'));
  assert.equal(
    basisLine(a),
    'statement of opposition (sprzeciw): 2 weeks from service 10.12.2026, art. 505 KPC; moved from 24.12.2026 (Christmas Eve) to 28.12.2026'
  );
});

test('the letter type quote covers the whole title (PL fee summons incl. SĄDOWEJ)', async () => {
  const a = analyzeLetter(await pagesOf('pl/08_fee_summons_no_service_date.pdf'));
  assert.equal(a.evidence.letterType.quote, 'WEZWANIE DO UISZCZENIA OPŁATY SĄDOWEJ');
});

test('a quote that is not in the letter is rejected (anti-hallucination guard)', async () => {
  const doc = buildDocument(await pagesOf('pl/01_payment_order_summary.pdf'));
  assert.ok(locateQuote(doc, 'DORĘCZONO\n10.12.2026'), 'whitespace differences are fine');
  assert.equal(locateQuote(doc, 'DORĘCZONO 11.12.2026'), null);
  assert.equal(locateQuote(doc, ''), null);
});

test('empty text (a scan) asks for manual entry; unrelated text is not a letter', () => {
  assert.equal(analyzeLetter(['']).status, 'no_text');
  assert.equal(analyzeLetter(['Faktura za energię elektryczną za listopad 2026']).status, 'not_a_letter');
  assert.equal(analyzeLetter(['Sygn. akt: I C 5/26. Zawiadomienie o terminie rozprawy.']).status, 'unknown_type');
});
