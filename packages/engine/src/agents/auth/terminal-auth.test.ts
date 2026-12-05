import {
  setTimeout as delay,
  setImmediate as nextTurn,
} from 'node:timers/promises';
import { expect, it, onTestFinished, vi } from 'vitest';
import type {
  AgentLaunch,
  LaunchLoginTerminal,
  LoginTerminalProcess,
} from '../agent-launch';
import { vendorRegistryIds } from '../vendor';
import { AuthTerminal } from './terminal-auth';

const launch: AgentLaunch = {
  projectId: 'project',
  agentId: 'agent',
  executable: 'agent',
  version: '1.0.0',
  args: [],
  cwd: '/',
  env: {},
  authContext: 'context',
};

type StartingProgram = {
  program: LoginTerminalProcess;
  exited: PromiseWithResolvers<{ exitCode: number }>;
  started: PromiseWithResolvers<LoginTerminalProcess>;
  launcher: () => Promise<LoginTerminalProcess>;
};

const startingProgram = (): StartingProgram => {
  const exited = Promise.withResolvers<{ exitCode: number }>();

  const program = {
    exited: exited.promise,
    write: vi.fn<LoginTerminalProcess['write']>(),
    resize: vi.fn<LoginTerminalProcess['resize']>(),
    close: vi.fn<LoginTerminalProcess['close']>(async () =>
      exited.resolve({ exitCode: 0 }),
    ),
  };

  const started = Promise.withResolvers<LoginTerminalProcess>();

  return {
    program,
    exited,
    started,
    launcher: (): Promise<LoginTerminalProcess> => started.promise,
  };
};

const terminalRun = {
  launch,
  methodId: 'terminal',
  signal: new AbortController().signal,
};

it('applies input sent while the sign-in program is still starting, in the order it was sent', async () => {
  const { program, exited, started, launcher } = startingProgram();
  const terminal = new AuthTerminal(launcher);

  const run = terminal.run(terminalRun);

  terminal.input({ type: 'write', text: 'a' });
  terminal.input({ type: 'resize', cols: 100, rows: 30 });
  terminal.input({ type: 'write', text: '\r' });
  started.resolve(program);
  exited.resolve({ exitCode: 0 });
  await run;

  expect(vi.mocked(program.write).mock.calls).toEqual([['a'], ['\r']]);
  expect(program.resize).toHaveBeenCalledWith(100, 30);
  expect(vi.mocked(program.write).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(program.resize).mock.invocationCallOrder[0] ?? 0,
  );
  expect(vi.mocked(program.resize).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(program.write).mock.invocationCallOrder[1] ?? 0,
  );
});

it('drops input sent while the sign-in program starts when it fails to start, and reports the launch failure', async () => {
  const { program, started, launcher } = startingProgram();
  const terminal = new AuthTerminal(launcher);

  const run = terminal.run(terminalRun);

  terminal.input({ type: 'write', text: '\r' });
  started.reject(new Error('Launch failed'));

  await expect(run).rejects.toThrow('Launch failed');
  expect(program.write).not.toHaveBeenCalled();
});

const ignoreOutput = (): void => {};

const claudeLogin = {
  ...terminalRun,
  launch: { ...launch, agentId: vendorRegistryIds.claude },
  methodId: 'claude-login',
};

it.each([
  { phase: 'during launch', early: true },
  { phase: 'after launch', early: false },
])(
  'completes sign-in from split output $phase without waiting for the polling interval',
  async ({ early }) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    onTestFinished(() => void vi.useRealTimers());
    const { program, exited } = startingProgram();
    let print: Parameters<LaunchLoginTerminal>[1] = ignoreOutput;

    const terminal = new AuthTerminal((_launch, onData) => {
      print = onData;
      print('Login ');

      if (early) print('successful');

      return Promise.resolve(program);
    });

    const run = terminal.run(claudeLogin);

    if (!early) {
      await nextTurn();
      print('successful');
    }

    const completed = await Promise.race([
      run.then(() => true),
      delay(500, false, { ref: false }),
    ]);

    // Let the old polling implementation exit too, so a failing assertion leaves no terminal running.
    exited.resolve({ exitCode: 0 });
    await run;
    expect(completed).toBe(true);
  },
);

it('reports a failed sign-in when the program exits with its final output', async () => {
  const { program, exited } = startingProgram();
  let print: Parameters<LaunchLoginTerminal>[1] = ignoreOutput;

  const terminal = new AuthTerminal((_launch, onData) => {
    print = onData;

    return Promise.resolve(program);
  });

  const run = terminal.run(claudeLogin);
  await nextTurn();
  print('Login successful');
  exited.resolve({ exitCode: 4 });

  await expect(run).rejects.toThrow('Login command failed with exit code: 4');
  expect(terminal.read(0)).toMatchObject({ closed: true, exitCode: 4 });
});

it('reports cancellation when a silent sign-in terminal closes because it was aborted', async () => {
  const { program, launcher, started } = startingProgram();
  const terminal = new AuthTerminal(launcher);
  const cancellation = new Error('Sign-in cancelled');
  const controller = new AbortController();

  const run = terminal.run({ ...claudeLogin, signal: controller.signal });
  started.resolve(program);
  await nextTurn();
  controller.abort(cancellation);

  await expect(run).rejects.toBe(cancellation);
  expect(terminal.read(0)).toEqual({ cursor: 0, output: '', closed: true });
});
