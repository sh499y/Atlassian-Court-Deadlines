// "Court letter" issue panel (F4 + F6 + F7 + F16 on one card).
// Shows what was read from the PDF, the deadline with its receipt, who gets the
// task and why, and one button for the lawyer: Confirm. If the letter has no
// service date, the lawyer enters it; the app never guesses.

import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  DatePicker,
  Heading,
  Inline,
  Link,
  LoadingButton,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { Quote, Receipt, fmt, pdfHref } from './receipt';
import { askAgent, rovoAvailable } from './askAgent';

const Panel = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [serviceDate, setServiceDate] = useState('');
  const [result, setResult] = useState(null);
  const [rovoOn, setRovoOn] = useState(false);

  const load = async (date) => {
    setLoading(true);
    setError(null);
    try {
      setData(await invoke('getLetter', date ? { serviceDate: date } : {}));
    } catch (e) {
      setError(String(e?.message ?? e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    rovoAvailable().then(setRovoOn);
  }, []);

  const AskButton = ({ caseNumber }) =>
    rovoOn && caseNumber ? (
      <Button appearance="subtle" onClick={() => askAgent(`Where does the deadline in ${caseNumber} come from?`)}>
        Ask the agent about this deadline
      </Button>
    ) : null;

  const confirm = async () => {
    setConfirming(true);
    setError(null);
    try {
      const r = await invoke('confirm', serviceDate ? { serviceDate } : {});
      if (r?.error) setError(r.error);
      else {
        setResult(r);
        await load(serviceDate || undefined);
      }
    } finally {
      setConfirming(false);
    }
  };

  if (loading && !data) return <Spinner label="Reading the letter" />;
  if (error && !data) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data) return null;

  if (data.deadlineTask) {
    const r = data.deadlineTask.receipt;
    return (
      <Stack space="space.200">
        <Heading size="small">Deadline receipt</Heading>
        {data.deadlineTask.letterKey && (
          <Text>
            {'Letter: '}
            <Link href={`/browse/${data.deadlineTask.letterKey}`}>{data.deadlineTask.letterKey}</Link>
          </Text>
        )}
        {r ? <Receipt r={r} /> : <Text>No receipt saved on this task.</Text>}
        {r?.assignment && (
          <Text>
            <Strong>{`Assigned: ${r.assignment.name ?? 'nobody'}`}</Strong>
            {` – ${r.assignment.reason}`}
          </Text>
        )}
        <AskButton caseNumber={r?.caseNumber} />
      </Stack>
    );
  }

  if (data.confirmed) {
    const r = data.confirmed.receipt;
    return (
      <Stack space="space.200">
        <SectionMessage appearance="success" title="Deadline confirmed">
          <Text>
            {'Task '}
            <Link href={`/browse/${data.confirmed.key}`}>{data.confirmed.key}</Link>
            {` · ${data.confirmed.summary}`}
          </Text>
          {(r?.assignment?.jiraAssigneeName || result?.jiraAssignee) && (
            <Text>{`Assigned in Jira to ${r?.assignment?.jiraAssigneeName ?? result.jiraAssignee}.`}</Text>
          )}
          {(r?.assignment?.fallbackNote || result?.fallbackNote) && <Text>{r?.assignment?.fallbackNote ?? result.fallbackNote}</Text>}
        </SectionMessage>
        {r && <Receipt r={r} />}
        {r?.assignment && (
          <Text>
            <Strong>{`Assigned: ${r.assignment.name ?? 'nobody'}`}</Strong>
            {` – ${r.assignment.reason}`}
          </Text>
        )}
        <AskButton caseNumber={r?.caseNumber} />
      </Stack>
    );
  }

  if (data.noPdf) {
    return (
      <SectionMessage appearance="information" title="No PDF on this issue">
        <Text>Attach the court letter as a PDF and reload the panel.</Text>
      </SectionMessage>
    );
  }
  if (data.error) {
    return <SectionMessage appearance="error" title={`Could not read ${data.attachment?.filename}`}><Text>{data.error}</Text></SectionMessage>;
  }

  const a = data.analysis;
  const ready = a.status === 'ready';

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">{a.letterName ?? 'Unknown letter type'}</Heading>
        <Text>
          {'Case '}
          <Strong>{a.caseNumber ?? '–'}</Strong>
          {a.court ? ` · ${a.court}` : ''}
          {` · ${data.attachment.filename}`}
        </Text>
      </Stack>

      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}

      {!ready && pdfHref(data.attachment) && (
        <Text>
          <Link href={pdfHref(data.attachment)} openNewTab>{`Open the letter PDF (${data.attachment.filename})`}</Link>
        </Text>
      )}

      {!ready && (
        <SectionMessage appearance="warning" title="The app needs your answer">
          <Text>{a.question}</Text>
        </SectionMessage>
      )}

      {a.status === 'needs_service_date' || (ready && a.serviceDateSource !== 'letter') ? (
        <Stack space="space.100">
          <Quote snip={a.snippets.letterType} label="Letter type" />
          <Quote snip={a.snippets.period} label="Period stated in the letter" />
          <Text>Service date (from the envelope or the e-delivery confirmation):</Text>
          <Inline space="space.100" alignBlock="center">
            <DatePicker value={serviceDate} onChange={(v) => setServiceDate(v)} placeholder="Pick the service date" />
            <Button onClick={() => load(serviceDate)} isDisabled={!serviceDate || loading}>
              Compute deadline
            </Button>
          </Inline>
        </Stack>
      ) : null}

      {ready && (
        <>
          <Receipt r={a} attachment={data.attachment} />
          {data.assignment && (
            <SectionMessage appearance="information" title={`Task goes to ${data.assignment.name ?? 'the partner'}`}>
              <Text>{`Rule ${data.assignment.rule}: ${data.assignment.reason}.`}</Text>
            </SectionMessage>
          )}
          <Inline space="space.100">
            <LoadingButton appearance="primary" isLoading={confirming} onClick={confirm}>
              {`Confirm deadline ${fmt(a.deadline)}`}
            </LoadingButton>
            <Button onClick={() => load(serviceDate || undefined)} isDisabled={loading}>Read again</Button>
            <AskButton caseNumber={a.caseNumber} />
          </Inline>
          <Text size="small" color="color.text.subtle">
            Supporting tool, not legal advice: check the receipt before confirming.
          </Text>
        </>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>
);
