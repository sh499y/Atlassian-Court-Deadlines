// Global page "Firm deadlines" (F9): tiles, upcoming deadlines with live
// escalation colours, letters waiting for a lawyer. Click a date → the receipt.

import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  Link,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Tooltip,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { LevelLozenge, Receipt, fmt, fmtDay } from './receipt';
import { askAgent, rovoAvailable } from './askAgent';

const Tile = ({ label, value, tone }) => (
  <Box
    padding="space.200"
    backgroundColor={tone ?? 'color.background.neutral'}
    xcss={{ borderRadius: 'border.radius', minWidth: '160px' }}
  >
    <Stack space="space.050">
      <Text size="small">{label}</Text>
      <Heading size="large">{String(value)}</Heading>
    </Stack>
  </Box>
);

// Colours of the "Next 3 weeks" strip, by escalation level: bold on the deadline day,
// subtle from the service date to the deadline.
const LEVEL_BG = {
  overdue: ['color.background.danger.bold', 'color.background.danger'],
  red: ['color.background.danger.bold', 'color.background.danger'],
  yellow: ['color.background.warning.bold', 'color.background.warning'],
  reminder: ['color.background.information.bold', 'color.background.information'],
  ok: ['color.background.neutral.bold', 'color.background.neutral'],
  done: ['color.background.success.bold', 'color.background.success'],
};
const CELL = { width: '26px', minWidth: '26px', height: '24px', borderRadius: 'border.radius' };
const LABEL = { width: '170px', minWidth: '170px' };

const Strip = ({ days, rows, onOpen }) => {
  const first = days[0]?.date;
  const last = days[days.length - 1]?.date;
  const visible = rows
    .filter((d) => d.deadline && (d.statusCategory !== 'done' || (d.deadline >= first && d.deadline <= last)))
    .filter((d) => d.deadline <= last || d.statusCategory !== 'done');
  if (!visible.length) return <Text>No deadlines in the next 3 weeks.</Text>;
  return (
    <Stack space="space.050">
      <Inline space="space.025" alignBlock="end">
        <Box xcss={LABEL} />
        {days.map((day) => {
          const head = (
            <Box xcss={{ ...CELL, height: '32px' }} backgroundColor={day.off ? 'color.background.disabled' : undefined}>
              <Stack alignInline="center">
                <Text size="small">{day.weekday.slice(0, 2)}</Text>
                <Text size="small">{day.day}</Text>
              </Stack>
            </Box>
          );
          return day.off ? (
            <Tooltip key={day.date} content={`${day.date.split('-').reverse().join('.')} – ${day.off}`}>
              {head}
            </Tooltip>
          ) : (
            <Box key={day.date}>{head}</Box>
          );
        })}
      </Inline>
      {visible.map((d) => {
        const [bold, subtle] = LEVEL_BG[d.level?.key] ?? LEVEL_BG.ok;
        const start = d.receipt?.serviceDate ?? d.deadline;
        const overdue = d.deadline < first;
        return (
          <Inline key={d.key} space="space.025" alignBlock="center">
            <Box xcss={LABEL}>
              <Button appearance="subtle" spacing="compact" onClick={() => onOpen(d)} isDisabled={!d.receipt}>
                {`${d.caseNumber ?? d.key} · ${(d.assignee ?? '').split(' ')[0]}`}
              </Button>
            </Box>
            {days.map((day, i) => {
              let bg = day.off ? 'color.background.disabled' : 'elevation.surface.sunken';
              let tip = null;
              if (day.date === d.deadline || (overdue && i === 0)) {
                bg = bold;
                tip = `${overdue ? 'Overdue since' : 'Deadline'} ${fmtDay(d.deadline)} – ${d.level?.label ?? ''}`;
              } else if (day.date >= start && day.date < d.deadline) {
                bg = subtle;
              }
              const cell = <Box xcss={CELL} backgroundColor={bg} />;
              return tip ? (
                <Tooltip key={day.date} content={tip}>
                  {cell}
                </Tooltip>
              ) : (
                <Box key={day.date}>{cell}</Box>
              );
            })}
          </Inline>
        );
      })}
      <Text size="small" color="color.text.subtle">
        Dark cell = deadline day, light bar = from service; red = escalate to partner / overdue, yellow = at risk, blue = due
        soon, grey = on track, green = done; greyed columns = weekends and public holidays (hover for the name). Click a
        case to see its receipt.
      </Text>
    </Stack>
  );
};

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const [checking, setChecking] = useState(false);
  const [rovoOn, setRovoOn] = useState(false);
  const [checkResult, setCheckResult] = useState(null);

  const runCheck = async () => {
    setChecking(true);
    setCheckResult(null);
    try {
      const r = await invoke('runEscalation');
      setCheckResult(
        r?.error
          ? { appearance: 'error', text: r.error }
          : {
              appearance: r.sent.length ? 'warning' : 'success',
              text:
                (r.sent.length
                  ? `${r.sent.length} notification(s) sent: ${r.sent.map((x) => `${x.key} → ${x.notified.join(', ')}`).join('; ')}.`
                  : `Checked ${r.checked} open deadline(s): nothing new to notify.`) +
                (r.datesSynced ? ` Calendar/Timeline dates updated on ${r.datesSynced} letter(s).` : '') +
                (r.priorityUpdated ? ` Priority updated on ${r.priorityUpdated} task(s).` : '') +
                (r.linksRepaired ? ` PDF links repaired on ${r.linksRepaired} task(s).` : ''),
            }
      );
      await load();
    } finally {
      setChecking(false);
    }
  };

  const load = async () => {
    setError(null);
    try {
      setData(await invoke('getDashboard'));
    } catch (e) {
      setError(String(e?.message ?? e));
    }
  };
  useEffect(() => {
    load();
    rovoAvailable().then(setRovoOn);
  }, []);

  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Loading deadlines" />;

  const head = {
    cells: [
      { key: 'date', content: 'Deadline' },
      { key: 'case', content: 'Case' },
      { key: 'action', content: 'Action' },
      { key: 'person', content: 'Person' },
      { key: 'status', content: 'Status' },
      { key: 'left', content: 'Working days left' },
      { key: 'level', content: 'Escalation' },
      { key: 'task', content: 'Task' },
    ],
  };
  const rows = data.deadlines.map((d) => ({
    key: d.key,
    cells: [
      {
        key: 'date',
        content: (
          <Button appearance="subtle" onClick={() => setOpen(d)} isDisabled={!d.receipt}>
            {fmtDay(d.deadline)}
          </Button>
        ),
      },
      { key: 'case', content: d.caseNumber ?? '–' },
      { key: 'action', content: d.action ?? d.summary },
      { key: 'person', content: d.jiraAssignee && d.jiraAssignee !== d.assignee ? `${d.assignee} (${d.jiraAssignee})` : d.assignee ?? 'unassigned' },
      { key: 'status', content: d.status },
      { key: 'left', content: d.level?.workingDaysLeft ?? '–' },
      {
        key: 'level',
        content: (
          <Stack space="space.050">
            <LevelLozenge level={d.level} />
            {d.escalation && (
              <Text size="small" color="color.text.subtle">{`Notified ${fmt(d.escalation.at.slice(0, 10))}: ${d.escalation.notified.join(', ')}`}</Text>
            )}
          </Stack>
        ),
      },
      { key: 'task', content: <Link href={`/browse/${d.key}`}>{d.key}</Link> },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="medium">{data.projectKey ? `Space ${data.projectKey}` : 'All spaces'}</Heading>
        <Inline space="space.100" alignBlock="center">
          <Text>{`Today ${fmtDay(data.today)}`}</Text>
          <Button onClick={load}>Refresh</Button>
          <LoadingButton appearance="primary" isLoading={checking} onClick={runCheck}>Run escalation check now</LoadingButton>
        </Inline>
      </Inline>

      {rovoOn && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text>Ask the Court Deadlines agent:</Text>
          <ButtonGroup>
            <Button onClick={() => askAgent("What's due this week and who is on it?")}>What&apos;s due this week?</Button>
            <Button onClick={() => askAgent("What's at risk right now?")}>What&apos;s at risk right now?</Button>
            <Button onClick={() => askAgent('A colleague is sick – help me hand over their deadlines. Ask me who and until when.')}>
              Someone is sick – hand over their deadlines
            </Button>
          </ButtonGroup>
        </Inline>
      )}

      {checkResult && (
        <SectionMessage appearance={checkResult.appearance}>
          <Text>{checkResult.text}</Text>
        </SectionMessage>
      )}

      <Inline space="space.200" shouldWrap>
        <Tile label="Open deadlines" value={data.tiles.open} />
        <Tile label="Due soon, not started" value={data.tiles.atRisk} tone="color.background.warning" />
        <Tile label="Escalated to partner" value={data.tiles.escalated} tone="color.background.danger" />
        <Tile label="Letters waiting for a lawyer" value={data.tiles.toConfirm} tone="color.background.information" />
      </Inline>
      <Text size="small" color="color.text.subtle">
        Counted in working days (weekends and Polish public holidays skipped). Not started 5 working days before → reminder
        to the person; 2 days before → at risk, the deputy is told too; 1 day before or overdue → escalated to the
        partner. Each level is notified once (comment with @mentions on the task), daily and with the button above.
      </Text>

      {data.strip && (
        <Stack space="space.100">
          <Heading size="medium">Next 3 weeks</Heading>
          <Strip days={data.strip} rows={data.deadlines} onOpen={setOpen} />
        </Stack>
      )}

      <Stack space="space.100">
        <Heading size="medium">Upcoming deadlines</Heading>
        <DynamicTable head={head} rows={rows} emptyView="No deadline tasks yet. Confirm a letter in its 'Court letter' panel." />
        <Text size="small" color="color.text.subtle">Click a date to see its receipt: the words in the letter, the rule and the calculation.</Text>
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">Letters waiting for a lawyer</Heading>
        {data.toConfirm.length === 0 && <Text>None.</Text>}
        {data.toConfirm.map((l) => (
          <Text key={l.key}>
            <Link href={`/browse/${l.key}`}>{l.key}</Link>
            {' · '}
            {l.analysis?.letterName ?? l.summary}
            {l.analysis?.caseNumber ? ` · ${l.analysis.caseNumber}` : ''}
            {l.analysis?.deadline ? ` · proposed ${fmt(l.analysis.deadline)} → ${l.analysis.proposedAssignee ?? 'partner'}` : ''}
            {l.needsReview ? ' · ' : ''}
            {l.needsReview && <Strong>{l.analysis?.question ?? 'needs review'}</Strong>}
          </Text>
        ))}
      </Stack>

      <ModalTransition>
        {open && (
          <Modal onClose={() => setOpen(null)} width="large">
            <ModalHeader>
              <ModalTitle>{`${open.caseNumber ?? ''} · ${open.action ?? ''}`}</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.200">
                <Receipt r={open.receipt} />
                {open.receipt?.assignment && (
                  <Text>
                    <Strong>{`Assigned: ${open.receipt.assignment.name ?? 'nobody'}`}</Strong>
                    {` – ${open.receipt.assignment.reason}`}
                  </Text>
                )}
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button onClick={() => setOpen(null)}>Close</Button>
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
