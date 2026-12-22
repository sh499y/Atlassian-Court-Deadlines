import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeDeadline, workingDaysBetween, isWorkingDay } from '../src/domain/calculator.js';
import { easterSunday, holidayName } from '../src/domain/holidays.js';
import { addMonths } from '../src/domain/dates.js';

const expected = JSON.parse(readFileSync(new URL('../../samples/court/expected_answers.json', import.meta.url)));

test('holidays match the independent Python list for 2026–2027', () => {
  for (const [iso, name] of Object.entries(expected.holidays_used)) {
    assert.equal(holidayName(iso), name, iso);
  }
  assert.equal(easterSunday(2026), '2026-04-05');
  assert.equal(easterSunday(2027), '2027-03-28');
  assert.equal(easterSunday(2028), '2028-04-16');
});

test('demo example: 10.12.2026 + 2 weeks → Mon 28.12.2026 with every shift explained', () => {
  const r = computeDeadline({ start: '2026-12-10', amount: 2, unit: 'weeks' });
  assert.equal(r.deadline, '2026-12-28');
  assert.equal(r.rawEnd, '2026-12-24');
  assert.deepEqual(
    r.shifts.map((s) => s.reason),
    ['Christmas Eve', 'Christmas Day', 'Second Day of Christmas', 'Sunday']
  );
});

test('every sample letter: same deadline and same steps as the reference calculator', () => {
  for (const l of expected.letters.filter((x) => x.service_date)) {
    const r = computeDeadline({ start: l.service_date, ...l.period });
    assert.equal(r.deadline, l.deadline, l.id);
    // The Python reference writes "1 weeks"; we write "1 week".
    assert.deepEqual(r.steps, l.steps.map((s) => s.replace(' 1 weeks', ' 1 week')), l.id);
  }
});

test('day periods do not count the day of service (11.01 + 7 days = 18.01)', () => {
  assert.equal(computeDeadline({ start: '2027-01-11', amount: 7, unit: 'days' }).deadline, '2027-01-18');
});

test('month periods end on the same date, or the last day of a shorter month', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  // 2027-04-30 is a Friday, so no shift.
  assert.equal(computeDeadline({ start: '2027-03-31', amount: 1, unit: 'months' }).deadline, '2027-04-30');
});

test('Easter and Corpus Christi push deadlines', () => {
  // 2027-03-15 + 2 weeks = Mon 29.03 = Easter Monday → Tue 30.03
  assert.equal(computeDeadline({ start: '2027-03-15', amount: 2, unit: 'weeks' }).deadline, '2027-03-30');
  assert.equal(isWorkingDay('2027-05-27'), false); // Corpus Christi
});

test('working days between dates skip weekends and holidays', () => {
  assert.equal(workingDaysBetween('2026-12-21', '2026-12-28'), 3); // 22, 23, 28
  assert.equal(workingDaysBetween('2026-12-28', '2026-12-21'), -3);
  assert.equal(workingDaysBetween('2026-12-22', '2026-12-22'), 0);
});

test('bad input is refused, not guessed', () => {
  assert.throws(() => computeDeadline({ start: '2026-12-10', amount: 0, unit: 'days' }));
  assert.throws(() => computeDeadline({ start: '2026-12-10', amount: 2, unit: 'fortnights' }));
  assert.throws(() => computeDeadline({ start: '10.12.2026', amount: 2, unit: 'weeks' }));
});

import { findRule, parsePeriod } from '../src/domain/rules.js';

test('what-if helpers: rule from words, period from text', () => {
  assert.equal(findRule('payment order')?.letterType, 'payment_order_summary');
  assert.equal(findRule('appeal')?.legalBasis, 'art. 369 KPC');
  assert.equal(findRule('judgment_with_reasons')?.letterType, 'judgment_with_reasons');
  assert.equal(findRule('court fee')?.letterType, 'summons_pay_court_fee');
  assert.equal(findRule('banana'), null);
  assert.deepEqual(parsePeriod('14 days'), { amount: 14, unit: 'days' });
  assert.deepEqual(parsePeriod('2 weeks'), { amount: 2, unit: 'weeks' });
  assert.deepEqual(parsePeriod('1 month'), { amount: 1, unit: 'months' });
  assert.deepEqual(parsePeriod('7'), { amount: 7, unit: 'days' });
  assert.equal(parsePeriod('two weeks'), null);
  // what-if: payment order served 15.12.2026 → 29.12.2026 (Tue), no shift
  assert.equal(computeDeadline({ start: '2026-12-15', amount: 2, unit: 'weeks' }).deadline, '2026-12-29');
});
