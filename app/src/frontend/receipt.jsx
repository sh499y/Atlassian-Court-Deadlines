// The deadline receipt (F16), shared by the issue panel and the dashboard.
// Three parts a lawyer can check in 10 seconds without trusting any AI:
//   1. Source – the exact words in the letter, highlighted, with the page
//   2. Rule   – action, period, legal basis
//   3. Calculation – every step from service to deadline, each shift with its reason

import React from 'react';
import { Box, Heading, Inline, Link, List, ListItem, Lozenge, Stack, Strong, Text } from '@forge/react';

/** Link to an attachment on this site, built from its id (works for old receipts too). */
export const pdfHref = (att) => (att?.id ? `/secure/attachment/${att.id}/${encodeURIComponent(att.filename ?? 'letter.pdf')}` : null);

export const fmt = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fmtDay = (iso) => (iso ? `${WEEKDAY[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${fmt(iso)}` : '–');

/** A sentence from the letter with the quoted words in bold on a yellow background. */
export const Quote = ({ snip, label }) => {
  if (!snip) return null;
  return (
    <Stack space="space.050">
      <Text size="small" color="color.text.subtle">{`${label} · page ${snip.page}`}</Text>
      <Box
        padding="space.100"
        backgroundColor="color.background.neutral"
        xcss={{ borderRadius: 'border.radius' }}
      >
        <Text>
          {snip.before}
          <Strong>{` »${snip.quote}« `}</Strong>
          {snip.after}
        </Text>
      </Box>
    </Stack>
  );
};

/**
 * @param {object} props
 * @param {object} props.r  analysis (panel) or saved receipt (dashboard): needs
 *   deadline, rule, calculation, snippets; optional serviceDateSource, confirmedByName, confirmedAt
 */
export const Receipt = ({ r, attachment }) => {
  const s = r.snippets ?? {};
  const pdf = r.attachment ?? attachment ?? null;
  const page = s.serviceDate?.page ?? s.letterType?.page ?? 1;
  const fromPerson = r.serviceDateSource && r.serviceDateSource !== 'letter';
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">{`Deadline: ${fmtDay(r.deadline)}`}</Heading>
        <Lozenge appearance="success">Computed by rules, not by AI</Lozenge>
      </Inline>

      <Stack space="space.100">
        <Heading size="xsmall">1. Source: the words in the letter</Heading>
        {pdfHref(pdf) && (
          <Text>
            <Link href={pdfHref(pdf)} openNewTab>{`Open the letter PDF (${pdf.filename}, page ${page})`}</Link>
          </Text>
        )}
        {fromPerson ? (
          <Text>{`Service date ${fmt(r.serviceDate)} – ${r.serviceDateSource} (the letter has no service stamp).`}</Text>
        ) : (
          <Quote snip={s.serviceDate} label="Service date" />
        )}
        <Quote snip={s.letterType} label="Letter type" />
        <Quote snip={s.period} label="Period stated in the letter" />
      </Stack>

      <Stack space="space.100">
        <Heading size="xsmall">2. Rule</Heading>
        <Text>
          <Strong>{r.rule.action}</Strong>
          {` · ${r.rule.period.amount} ${r.rule.period.unit} from service · `}
          <Strong>{r.rule.legalBasis}</Strong>
          {r.rule.periodSource === 'letter' ? ' · period set by the court in the letter' : ' · period fixed by the code'}
        </Text>
        {r.rule.periodNote && <Text size="small" color="color.text.subtle">{r.rule.periodNote}</Text>}
      </Stack>

      <Stack space="space.100">
        <Heading size="xsmall">3. Calculation</Heading>
        <List type="ordered">
          {r.calculation.steps.map((step) => (
            <ListItem key={step}>{step}</ListItem>
          ))}
        </List>
      </Stack>

      {r.confirmedByName && (
        <Text size="small" color="color.text.subtle">{`Confirmed by ${r.confirmedByName} on ${fmt((r.confirmedAt ?? '').slice(0, 10))}.`}</Text>
      )}
    </Stack>
  );
};

const LEVEL_APPEARANCE = {
  done: 'success',
  ok: 'default',
  reminder: 'inprogress',
  yellow: 'moved',
  red: 'removed',
  overdue: 'removed',
};

export const LevelLozenge = ({ level }) =>
  level ? <Lozenge appearance={LEVEL_APPEARANCE[level.key] ?? 'default'} isBold={level.rank >= 4}>{level.label}</Lozenge> : null;
