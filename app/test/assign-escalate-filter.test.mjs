import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignTask, rebalancePlan, handOverPlan, handOverWindow } from '../src/domain/assign.js';
import { escalationLevel, notifyFor, pickPriority, priorityFor, shouldNotify } from '../src/domain/escalation.js';
import { classifyMail, senderMatches } from '../src/domain/filter.js';
import { analyzeLetter } from '../src/domain/analyze.js';
import { pdfPages } from '../src/domain/pdftext.js';

const samples = new URL('../../samples/', import.meta.url);
const team = JSON.parse(readFileSync(new URL('demo_team.json', samples)));
const letters = JSON.parse(readFileSync(new URL('court/expected_answers.json', samples))).letters;

test('assignment of every sample letter matches demo_team.json expected_assignments', () => {
  const today = '2026-12-16';
  for (const l of letters) {
    const want = team.expected_assignments[l.id];
    const got = assignTask({ caseNumber: l.case_number, deadline: l.deadline, today, team, load: { kasia: 3, ania: 1 } });
    if (want.rule === 'no service date') continue; // no deadline → no task (intake agent asks)
    assert.equal(got.rule, want.rule, l.id);
    if (want.rule === 3) {
      assert.equal(got.person.key, 'ania', 'least loaded civil lawyer (Tomek on leave)');
      assert.match(got.reason, /Tomek on leave until 4\.01/);
    } else {
      assert.equal(got.person.key, want.person, l.id);
      assert.equal(got.reason, want.reason, l.id);
    }
  }
});

test('nobody available → the partner decides (rule 4)', () => {
  const got = assignTask({ caseNumber: null, deadline: null, today: '2026-12-16', team });
  assert.equal(got.rule, 4);
  assert.equal(got.person.key, 'partner');
});

test('escalation ladder: T−5 reminder, T−2 yellow, T−1 red, overdue; started work is not escalated', () => {
  const at = (today, statusCategory = 'new') => escalationLevel({ deadline: '2026-12-28', today, statusCategory }).key;
  assert.equal(at('2026-12-14'), 'ok'); // 7 working days left
  assert.equal(at('2026-12-18'), 'reminder'); // 21, 22, 23, 28 → 4
  assert.equal(at('2026-12-22'), 'yellow'); // 23, 28 → 2
  assert.equal(at('2026-12-23'), 'red'); // 28 → 1
  assert.equal(at('2026-12-23', 'indeterminate'), 'ok');
  assert.equal(at('2026-12-29', 'indeterminate'), 'overdue');
  assert.equal(at('2026-12-29', 'done'), 'done');
  const label = (today, statusCategory = 'new') => escalationLevel({ deadline: '2026-12-28', today, statusCategory }).label;
  assert.equal(label('2026-12-18'), '4 working days left');
  assert.equal(label('2026-12-22'), '2 working days left – at risk');
  assert.equal(label('2026-12-23'), 'Due next working day – escalate to partner');
  assert.equal(label('2026-12-28'), 'Due today – escalate to partner');
  assert.equal(label('2026-12-29'), 'Overdue – escalate to partner');
  assert.equal(label('2026-12-14'), 'On track');
  const red = escalationLevel({ deadline: '2026-12-28', today: '2026-12-23', statusCategory: 'new' });
  assert.deepEqual(notifyFor(red, { assigneeKey: 'kasia', deputyKey: 'ania', partnerKey: 'partner' }), ['kasia', 'partner']);
});

test('trusted sender patterns', () => {
  assert.ok(senderMatches('biuro.podawcze@so-przykladowo.example', '*@so-przykladowo.example'));
  assert.ok(!senderMatches('x@so-przykladowo.example.evil', '*@so-przykladowo.example'));
});

test('filter: all 15 sample emails land in the expected class', async () => {
  const inbox = JSON.parse(readFileSync(new URL('../test/fixtures/inbox.json', import.meta.url)));
  const expected = JSON.parse(readFileSync(new URL('inbox/expected_filter.json', samples))).mails;
  for (const mail of inbox) {
    const attachments = [];
    for (const filename of mail.attachments) {
      const path = filename.startsWith('invoice')
        ? new URL(`inbox/attachments/${filename}`, samples)
        : new URL(`court/pl/${filename}`, samples);
      const { pages } = await pdfPages(new Uint8Array(readFileSync(path)));
      attachments.push({ filename, analysis: analyzeLetter(pages) });
    }
    const got = classifyMail({ ...mail, attachments }, team.trusted_senders);
    const want = expected.find((e) => e.file === mail.file).class;
    assert.equal(got.class, want, `${mail.file}: ${got.reasons.join('; ')}`);
  }
});

test('escalation notifies each level once, and only when it goes up', () => {
  const at = (today) => escalationLevel({ deadline: '2026-12-28', today, statusCategory: 'new' });
  assert.equal(shouldNotify(at('2026-12-14'), null), false, 'on track: nothing');
  assert.equal(shouldNotify(at('2026-12-18'), null), true, 'first reminder');
  const afterReminder = { level: 'reminder', rank: at('2026-12-18').rank };
  assert.equal(shouldNotify(at('2026-12-21'), afterReminder), false, 'still reminder: not again');
  assert.equal(shouldNotify(at('2026-12-22'), afterReminder), true, 'at risk: new level');
  const afterRed = { level: 'red', rank: at('2026-12-23').rank };
  assert.equal(shouldNotify(at('2026-12-23'), afterRed), false, 'red twice: no');
  assert.equal(shouldNotify(at('2026-12-29'), afterRed), true, 'overdue after red: yes');
  assert.equal(shouldNotify(escalationLevel({ deadline: '2026-12-28', today: '2026-12-29', statusCategory: 'done' }), null), false, 'done: never');
});

test('hand-over: sick lawyer → deputy; deputy also away → least loaded in area → partner', () => {
  const today = '2026-12-22';
  const kasiaTasks = [
    { key: 'LAW-3', caseNumber: 'I Nc 77/26', deadline: '2026-12-28' },
    { key: 'LAW-9', caseNumber: 'I C 300/26', deadline: '2026-12-23' },
  ];
  const sick = { from: today, to: '2026-12-30', reason: 'sick', label: 'sick until 30.12' };
  const plan = handOverPlan({ tasks: kasiaTasks, personKey: 'kasia', absence: sick, today, team });
  assert.deepEqual(plan.map((p) => [p.key, p.to.key, p.rule]), [
    ['LAW-9', 'ania', 'deputy'],
    ['LAW-3', 'ania', 'deputy'],
  ]);
  assert.equal(plan[0].reason, 'Kasia sick until 30.12 – handed over to Ania (deputy)');

  // Ania sick; her deputy Kasia is away too; commercial area: Tomek on leave → partner.
  const kasiaAway = { ...team, staff: team.staff.map((s) => (s.key === 'kasia' ? { ...s, absences: [{ from: today, to: '2027-01-10', label: 'away' }] } : s)) };
  const p2 = handOverPlan({
    tasks: [
      { key: 'LAW-5', caseNumber: 'X GC 45/26', deadline: '2026-12-23' },
      { key: 'LAW-7', caseNumber: 'II Ns 58/26', deadline: '2026-12-29' },
    ],
    personKey: 'ania',
    absence: { from: today, to: '2026-12-31', label: 'sick until 31.12' },
    today,
    team: kasiaAway,
  });
  assert.equal(p2[0].to.key, 'partner');
  assert.equal(p2[0].rule, 'partner');
  // civil area: Kasia away, Tomek on leave, Ania sick → partner as well
  assert.equal(p2[1].to.key, 'partner');
});

test('hand-over window: sick until Wed 23.12 → back Mon 28.12 → buffer 28–29.12; later deadlines stay', () => {
  const tasks = [
    { key: 'LAW-12', deadline: '2027-01-08' },
    { key: 'LAW-3', deadline: '2026-12-28' },
    { key: 'LAW-4', deadline: '2026-12-29' },
    { key: 'LAW-5', deadline: '2026-12-30' },
  ];
  const w = handOverWindow(tasks, { from: '2026-12-22', to: '2026-12-23', reason: 'sick' });
  assert.equal(w.returnDay, '2026-12-28');
  assert.equal(w.horizon, '2026-12-29');
  assert.deepEqual(w.move.map((t) => t.key), ['LAW-3', 'LAW-4']);
  assert.deepEqual(w.keep.map((t) => t.key), ['LAW-5', 'LAW-12']);
  assert.equal(
    w.summary,
    '22.12–23.12 sick · 24.12–27.12 days off (Christmas Eve, Christmas Day, Second Day of Christmas, Sunday) · back 28.12 · 28.12–29.12 buffer (2 working days to prepare) → hand over deadlines due by 29.12'
  );
});

test('hand-over window: back on a working day, no days off; one-day absence; no end date = everything', () => {
  const w = handOverWindow([{ key: 'A', deadline: '2027-01-12' }, { key: 'B', deadline: '2027-01-13' }], { from: '2027-01-07', to: '2027-01-08', reason: 'sick' });
  // Fri 8.01 → weekend off → back Mon 11.01, buffer 11–12.01
  assert.equal(w.returnDay, '2027-01-11');
  assert.equal(w.horizon, '2027-01-12');
  assert.deepEqual(w.move.map((t) => t.key), ['A']);
  assert.match(w.summary, /09\.01–10\.01 days off \(Saturday, Sunday\)/);

  const one = handOverWindow([{ key: 'C', deadline: '2027-01-14' }], { from: '2027-01-12', to: '2027-01-12', reason: 'court hearing' });
  assert.equal(one.horizon, '2027-01-14');
  assert.match(one.summary, /^12\.01 court hearing · back 13\.01/);

  const all = handOverWindow([{ key: 'D', deadline: '2030-01-01' }], { from: '2026-12-22', to: '9999-12-31', reason: 'absent' });
  assert.deepEqual(all.move.map((t) => t.key), ['D']);
  assert.equal(all.horizon, null);
});

test('Jira priority follows the escalation level, with fallbacks for missing names', () => {
  const site = [
    { id: '1', name: 'Highest' },
    { id: '2', name: 'High' },
    { id: '3', name: 'Medium' },
    { id: '4', name: 'Low' },
  ];
  assert.equal(pickPriority('ok', site).name, 'Medium');
  assert.equal(pickPriority('reminder', site).name, 'High');
  assert.equal(pickPriority('yellow', site).name, 'Highest');
  assert.equal(pickPriority('red', site).name, 'Highest', 'no Critical on this site → Highest');
  assert.equal(pickPriority('overdue', [...site, { id: '9', name: 'critical' }]).name, 'critical', 'case-insensitive');
  assert.equal(pickPriority('yellow', [{ id: '2', name: 'High' }]).name, 'High', 'fallback');
  assert.equal(pickPriority('done', site), null, 'done: leave unchanged');
  assert.equal(pickPriority('reminder', [{ id: '3', name: 'Medium' }]), null, 'name missing: skip');
  assert.deepEqual(priorityFor('red'), ['Critical', 'Highest']);
});

test('rebalance: Ania has all 4 deadlines, Kasia none, Tomek on leave → latest civil ones move to Kasia', () => {
  const tasks = [
    { key: 'LAW-5', staffKey: 'ania', caseNumber: 'X GC 45/26', deadline: '2026-12-23' },
    { key: 'LAW-9', staffKey: 'ania', caseNumber: 'I C 300/26', deadline: '2026-12-23' },
    { key: 'LAW-3', staffKey: 'ania', caseNumber: 'I Nc 77/26', deadline: '2026-12-28' },
    { key: 'LAW-7', staffKey: 'ania', caseNumber: 'I C 98/26', deadline: '2027-01-04' },
  ];
  const p = rebalancePlan({ tasks, today: '2026-12-22', team });
  assert.deepEqual(p.overloaded, ['ania']);
  assert.equal(p.average, 2);
  assert.deepEqual(p.moves.map((m) => [m.key, m.to.key]), [['LAW-7', 'kasia'], ['LAW-3', 'kasia']]);
  assert.match(p.moves[0].reason, /Ania has 4 deadlines in the next 14 days \(team average 2\.0\) – moved to Kasia, who has 0/);
  // balanced team: nothing to do
  const even = rebalancePlan({ tasks: [tasks[0], { ...tasks[1], staffKey: 'kasia' }], today: '2026-12-22', team });
  assert.equal(even.moves.length, 0);
});
