import type { AgentAuthTerminalFrame } from '@repo/contracts';
import { terminalLogin } from '@repo/mocks/agent/terminal-login';
import { createTRPCClient, createWSClient, wsLink } from '@trpc/client';
import { expect, it, onTestFinished } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { AppPageSocket } from '#mocks/app-socket';
import {
  type Host,
  methodId,
  readTerminal,
  subject,
} from '#mocks/auth-terminal';
import type {
  LaunchLoginTerminal,
  LoginTerminalProcess,
} from '../agent-launch';

type TerminalStream = Awaited<
  ReturnType<Host['caller']['agents']['authTerminalOutput']>
>;

interface SignIn {
  host: Host;
  result: ReturnType<Host['caller']['agents']['authenticate']>;
  print: Parameters<LaunchLoginTerminal>[1];
  open: (
    lastEventId?: string,
  ) => Promise<{
    abort: AbortController;
    frames: ReturnType<TerminalStream[typeof Symbol.asyncIterator]>;
  }>;
}

async function signIn(): Promise<SignIn> {
  const started = Promise.withResolvers<Parameters<LaunchLoginTerminal>[1]>();
  const exited = Promise.withResolvers<{ exitCode: number }>();

  const host = await startAcpEngine({
    ...terminalLogin,
    steps: [],
    launchLoginTerminal: async (
      _launch,
      output,
    ): Promise<LoginTerminalProcess> => {
      started.resolve(output);

      return {
        exited: exited.promise,
        write: (text): void => output(text),
        resize: (): void => {},
        close: async (): Promise<void> => exited.resolve({ exitCode: 0 }),
      };
    },
  });

  await host.caller.session.new(emptySessionInput);
  const result = host.caller.agents.authenticate({ ...subject, methodId });

  const open: SignIn['open'] = async (lastEventId) => {
    const abort = new AbortController();
    onTestFinished(() => abort.abort());
    const caller = host.createCaller({ signal: abort.signal });

    const stream = await caller.agents.authTerminalOutput({
      ...subject,
      cursor: 0,
      lastEventId,
    });

    return { abort, frames: stream[Symbol.asyncIterator]() };
  };

  return { host, result, print: await started.promise, open };
}

it('streams output in order, resumes from the last tracked cursor and leaves polling available', async () => {
  const { host, result, print, open } = await signIn();
  const first = await open();
  const prompt = first.frames.next();

  print('Sign in');
  await expect(prompt).resolves.toMatchObject({
    done: false,
    value: expect.arrayContaining([
      '7',
      { cursor: 7, output: 'Sign in', closed: false },
    ]),
  });

  const idle = first.frames.next();

  first.abort.abort();
  await expect(idle).resolves.toMatchObject({ done: true });
  print(' in your browser');
  const resumed = await open('7');

  await expect(resumed.frames.next()).resolves.toMatchObject({
    done: false,
    value: expect.arrayContaining([
      '23',
      { cursor: 23, output: ' in your browser', closed: false },
    ]),
  });
  expect(await readTerminal(host)).toEqual({
    cursor: 23,
    output: 'Sign in in your browser',
    closed: false,
  });

  const input = resumed.frames.next();
  await host.caller.agents.authTerminalInput({
    ...subject,
    input: { type: 'write', text: '\r' },
  });
  await expect(input).resolves.toMatchObject({
    value: expect.arrayContaining([
      '24',
      { cursor: 24, output: '\r', closed: false },
    ]),
  });

  const closing = resumed.frames.next();
  await host.caller.agents.cancelAuthenticate(subject);
  await expect(result).resolves.toMatchObject({ status: 'failed' });
  await expect(closing).resolves.toMatchObject({
    value: expect.arrayContaining([
      '24',
      { cursor: 24, output: '', closed: true },
    ]),
  });
  await expect(resumed.frames.next()).resolves.toMatchObject({ done: true });
});

it('replays only new output on the same subscription after its WebSocket reconnects', async () => {
  const { host, result, print } = await signIn();
  const socket = createWSClient({
    WebSocket: AppPageSocket,
    url: host.url.replace(/^http/u, 'ws'),
  });
  const client = createTRPCClient<AppRouter>({
    links: [wsLink({ client: socket })],
  });
  const frames: AgentAuthTerminalFrame[] = [];
  const errors: unknown[] = [];
  const subscription = client.agents.authTerminalOutput.subscribe(
    { ...subject, cursor: 0 },
    {
      onData: (value) => frames.push('id' in value ? value.data : value),
      onError: (error) => errors.push(error),
    },
  );
  onTestFinished(async () => {
    subscription.unsubscribe();
    await socket.close();
  });

  print('Continue');
  await expect
    .poll(() => frames.map(({ output }) => output))
    .toEqual(['Continue']);
  const previous = socket.connection?.ws;

  expect(previous).toBeDefined();
  previous?.close();
  print(' in your browser');
  await expect
    .poll(() => frames.map(({ output }) => output))
    .toEqual(['Continue', ' in your browser']);
  expect(socket.connection?.ws).not.toBe(previous);
  expect(errors).toEqual([]);

  await host.caller.agents.cancelAuthenticate(subject);
  await result;
});
