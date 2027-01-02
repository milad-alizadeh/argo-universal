import { expect, it, onTestFinished, vi } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpRow } from '#mocks/acp-feed';
import { createFakeTerminals } from '#mocks/fake-terminals';
import type { FakeTerminal } from '#mocks/fake-terminals';
import { commandMarkers } from './terminal-command';

const { begin, end } = commandMarkers;

async function sessionWithTerminals(): Promise<{
  host: Awaited<ReturnType<typeof startAcpEngine>>;
  terminals: ReturnType<typeof createFakeTerminals>;
  sessionId: string;
}> {
  const terminals = createFakeTerminals();

  const host = await startAcpEngine({
    steps: [],
    terminalSpawner: terminals.spawn,
  });

  onTestFinished(terminals.end);
  const { sessionId } = await host.caller.session.new(emptySessionInput);

  return { host, terminals, sessionId };
}

const typed = (terminal: FakeTerminal): string => terminal.written.join('');

it('opens a Terminal, types the command into it and shows what it printed in the Feed', async () => {
  const { host, terminals, sessionId } = await sessionWithTerminals();
  const { checkout } = await host.caller.session.get({ sessionId });

  const started = host.caller.terminal.run({ sessionId, command: 'echo hi' });
  const terminal = await terminals.next();
  const { shellId, rowId } = await started;

  // The command runs only because it was pressed, and only once.
  expect(typed(terminal)).toContain('echo hi');
  expect(typed(terminal).split('echo hi')).toHaveLength(2);

  const opening = await waitForAcpRow(
    host,
    sessionId,
    (row) => row.id === rowId,
  );

  expect(opening).toMatchObject({
    sessionUpdate: 'tool_call_update',
    kind: 'execute',
    status: 'in_progress',
    title: 'echo hi',
    content: [{ type: 'terminal', command: 'echo hi', cwd: checkout.path }],
    _meta: { argo: { ranByPerson: true } },
  });

  terminal.print(`${begin}hi\r\n${end(0)}`);

  const settled = await waitForAcpRow(
    host,
    sessionId,
    (row) => row.id === rowId && row.state === 'settled',
  );

  expect(settled).toMatchObject({
    status: 'completed',
    content: [{ type: 'terminal', output: 'hi', exitStatus: { exitCode: 0 } }],
  });

  await host.caller.terminal.close({ sessionId, shellId });
});

it('runs a second command in the same Terminal', async () => {
  const { host, terminals, sessionId } = await sessionWithTerminals();

  const first = await host.caller.terminal.run({
    sessionId,
    command: 'echo one',
  });

  const terminal = await terminals.next();
  terminal.print(`${begin}one\r\n${end(0)}`);

  const second = await host.caller.terminal.run({
    sessionId,
    command: 'echo two',
  });

  expect(second.shellId).toBe(first.shellId);
  expect(terminals.started).toHaveLength(1);
  await vi.waitFor(() => expect(typed(terminal)).toContain('echo two'));
});

it('reports what a failed command printed and exited with', async () => {
  const { host, terminals, sessionId } = await sessionWithTerminals();

  const { rowId } = await host.caller.terminal.run({
    sessionId,
    command: 'false',
  });

  const terminal = await terminals.next();
  terminal.print(`${begin}not found\r\n${end(127)}`);

  const settled = await waitForAcpRow(
    host,
    sessionId,
    (row) => row.id === rowId && row.state === 'settled',
  );

  expect(settled).toMatchObject({
    status: 'failed',
    content: [
      { type: 'terminal', output: 'not found', exitStatus: { exitCode: 127 } },
    ],
  });
});

// Two presses are two commands: the second waits, so neither reads the other's output as its own.
it('runs a second press only once the first command has ended', async () => {
  const { host, terminals, sessionId } = await sessionWithTerminals();

  const first = await host.caller.terminal.run({
    sessionId,
    command: 'echo one',
  });

  const terminal = await terminals.next();

  const second = await host.caller.terminal.run({
    sessionId,
    command: 'echo two',
  });

  expect(typed(terminal)).not.toContain('echo two');

  terminal.print(`${begin}one\r\n${end(0)}`);

  await waitForAcpRow(
    host,
    sessionId,
    (row) => row.id === first.rowId && row.state === 'settled',
  );

  await vi.waitFor(() => expect(typed(terminal)).toContain('echo two'));

  terminal.print(`${begin}two\r\n${end(0)}`);

  const settled = await waitForAcpRow(
    host,
    sessionId,
    (row) => row.id === second.rowId && row.state === 'settled',
  );

  expect(settled).toMatchObject({
    content: [{ type: 'terminal', output: 'two' }],
  });
});
