import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { hasExited, once, releaseProcessGroup } from '@repo/process';
import { supportsProcessGroups } from '@repo/process/group';
import { z } from 'zod';
import type { AgentLaunch } from '..';
import { agentEnvironment } from '../launch/agent-environment';
import { ProcessOutput, exitDrainMs } from './process-output';
import { agentProcessWrapper } from './process-wrapper';
import type { AcpProcess } from './resources/resource-types';

export { AgentProcessExitError } from './process-output';

export type AcpChild = ChildProcessWithoutNullStreams;

const quote = (argument: string): string =>
  `'${argument.replaceAll("'", "'\\''")}'`;

const ownProcess = (child: AcpChild): AcpProcess => {
  const output = new ProcessOutput(child);
  const exited = output.observeExit();

  return {
    stream: output.stream(),
    exited,
    exitError: output.exitError,
    terminate: async () => {
      child.kill('SIGTERM');
      await exited;
    },
  };
};

const agentCommand = (launch: AgentLaunch) => ({
  command: process.env.SHELL ?? '/bin/sh',
  args: [
    '-c',
    `exec ${[launch.executable, ...launch.args].map(quote).join(' ')}`,
  ],
});

const spawnAgent = (launch: AgentLaunch, env: NodeJS.ProcessEnv): AcpChild => {
  const { command, args } = agentCommand(launch);

  return spawn(command, args, {
    cwd: launch.cwd,
    env,
    detached: supportsProcessGroups,
    stdio: 'pipe',
  });
};

const AgentExit = z.object({
  code: z.number().nullable(),
  signal: z.string().nullable(),
});

const agentStopGraceMs = 500;

async function releaseAgentGroup(pid: number | undefined): Promise<void> {
  if (pid === undefined) return;

  try {
    process.kill(-pid, 'SIGTERM');
    await delay(agentStopGraceMs);
  } catch (error) {
    if (!isMissingGroup(error)) throw error;
  }

  if ((await releaseProcessGroup(pid)) !== 'released')
    throw new Error(`Agent process group ${pid} did not stop`);
}

const isMissingGroup = (error: unknown): boolean =>
  error instanceof Error &&
  'code' in error &&
  (error.code === 'ESRCH' || error.code === 'EPERM');

function superviseAgent(child: AcpChild): AcpProcess {
  const output = new ProcessOutput(child);
  const agentExit = new Promise<z.infer<typeof AgentExit>>(
    (resolve, reject) => {
      child.once('message', (message) => {
        const parsed = AgentExit.safeParse(message);
        if (parsed.success) resolve(parsed.data);
        else reject(parsed.error);
      });
    },
  );
  const release = once(() => releaseAgentGroup(child.pid));
  const exited = output.observeExit(agentExit);

  void exited.then(release).catch(console.error);

  return {
    stream: output.stream(),
    exited,
    exitError: output.exitError,
    terminate: async () => {
      await release();
      await exited;
    },
  };
}

export async function launchAcpProcess(
  launch: AgentLaunch,
): Promise<AcpProcess> {
  const env = await agentEnvironment(launch);
  if (!supportsProcessGroups) return ownProcess(spawnAgent(launch, env));

  const child = spawn(process.execPath, ['-e', agentProcessWrapper], {
    cwd: launch.cwd,
    env: { NODE_ENV: process.env.NODE_ENV },
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  });
  const agent = superviseAgent(child);

  try {
    await new Promise<void>((resolve, reject) => {
      child.send({ ...agentCommand(launch), env }, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  } catch (error) {
    // A failed launch still owns the wrapper if it started.
    if (!hasExited(child)) await agent.terminate();

    throw error;
  }

  return agent;
}

export async function launchAgentStatus(
  launch: AgentLaunch,
  signal: AbortSignal,
): Promise<AcpChild> {
  const command = { ...launch, sessionAccess: undefined };
  const env = await agentEnvironment(command);

  signal.throwIfAborted();

  return spawnAgent(command, env);
}

export function stopAgentStatus(child: AcpChild): void {
  if (!child.pid) return;

  try {
    signalStatus(child, child.pid);
  } catch {
    // An Agent that already exited needs no signal.
  }
}

function signalStatus(child: AcpChild, pid: number): void {
  if (supportsProcessGroups) process.kill(-pid, 'SIGKILL');
  else child.kill('SIGKILL');
}

export const drainProcessExit = async (process: AcpProcess): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      process.exited,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, exitDrainMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

export const rejectClosedOpening = async (
  process: AcpProcess | undefined,
  cause: unknown,
): Promise<never> => {
  if (!process) throw cause;
  await drainProcessExit(process);
  throw process.exitError ? process.exitError() : cause;
};
