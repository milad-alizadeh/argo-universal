import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ChangesSummary } from '@repo/contracts';
import type { ScriptedStep } from '@repo/mocks/agent/scripted-scenario';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

type SurfaceTotals = {
  row: ChangesSummary | null | undefined;
  header: ChangesSummary;
  panel: ChangesSummary;
};

// What each surface shows: the Session list row, the Session page's header and the Changes panel.
async function readTotals(
  host: Host,
  sessionId: string,
): Promise<SurfaceTotals> {
  const [list, snapshot, changes] = await Promise.all([
    host.caller.session.list({}),
    host.caller.session.get({ sessionId }),
    host.caller.session.changes({ sessionId }),
  ]);

  return {
    row: list.sessions.find((session) => session.sessionId === sessionId)
      ?.changes,
    header: snapshot.changes,
    panel: changes.summary,
  };
}

const sameTotals = (totals: ChangesSummary): SurfaceTotals => ({
  row: totals,
  header: totals,
  panel: totals,
});

// A point the scripted Turn waits at until the test releases it.
type Gate = {
  step: ScriptedStep;
  entered: Promise<void>;
  release: () => void;
};

const gate = (): Gate => {
  const entered = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();

  return {
    step: { type: 'gate', waitFor: released.promise, entered },
    entered: entered.promise,
    release: released.resolve,
  };
};

// A shell command that changed the Checkout, as an Agent reports it once it has run.
const settledCommand: ScriptedStep = {
  type: 'update',
  update: {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'generate',
    title: 'pnpm generate',
    kind: 'execute',
    status: 'completed',
  },
};

it('shows a shell command’s changes on the row, the header and the Changes alike before the Turn ends', async () => {
  const command = gate();
  const turnEnd = gate();

  const host = await startAcpEngine({
    steps: [command.step, settledCommand, turnEnd.step],
  });

  const { sessionId } = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Generate the client' }],
  });

  await command.entered;
  const { checkout } = await host.caller.session.get({ sessionId });

  await writeFile(join(checkout.path, 'one.txt'), 'One\n');
  await writeFile(join(checkout.path, 'two.txt'), 'Two\nLines\n');
  command.release();
  await turnEnd.entered;

  await expect
    .poll(() => readTotals(host, sessionId))
    .toEqual(sameTotals({ files: 2, additions: 3, deletions: 0 }));

  turnEnd.release();
  await waitForAcpSessionIdle(host, sessionId);
});

it('shows on the row and the header the totals the Changes last read', async () => {
  const host = await startAcpEngine({ steps: [] });

  const { sessionId } = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Open the Session' }],
  });

  await waitForAcpSessionIdle(host, sessionId);
  const { checkout } = await host.caller.session.get({ sessionId });

  // The Turn's own reading has settled before the Checkout changes.
  await expect
    .poll(() => readTotals(host, sessionId))
    .toEqual(sameTotals({ files: 0, additions: 0, deletions: 0 }));

  // Changed outside any Tool call, as by the person's own editor.
  await writeFile(join(checkout.path, 'notes.txt'), 'A note\n');
  const { summary } = await host.caller.session.changes({ sessionId });

  expect(summary).toEqual({ files: 1, additions: 1, deletions: 0 });
  await expect
    .poll(() => readTotals(host, sessionId))
    .toEqual(sameTotals(summary));
});
