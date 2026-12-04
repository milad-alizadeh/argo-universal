import {
  spawn,
  type ChildProcess,
  type ChildProcessWithoutNullStreams,
} from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { stopProcessGroup, supportsProcessGroups } from '@repo/process/group';
import { z } from 'zod';
import type { AgentLaunch } from '..';
import {
  forgetProcessOwner,
  recordAgentOwner,
} from '../../lib/terminal-owner-record';
import { writePiLauncher } from '../../operations/pi-launcher';
import { agentEnvironment } from '../launch/agent-environment';
import { vendorRegistryIds, vendorSessionEnvironment } from '../vendor';
import { ProcessOutput, exitDrainMs } from './process-output';
import { agentProcessWrapper } from './process-wrapper';
import type { AcpProcess } from './resources/resource-types';

export { AgentProcessExitError } from './process-output';

export type AcpChild = ChildProcess &
  Pick<ChildProcessWithoutNullStreams, 'stdin' | 'stdout' | 'stderr'>;

const quote = (argument: string): string =>
  `'${argument.replaceAll("'", "'\\''")}'`;

const observeDirectAgent = (child: AcpChild): AcpProcess => {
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

type AgentCommand = { command: string; args: string[] };

const agentCommand = (launch: AgentLaunch): AgentCommand => ({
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

async function releaseAgentGroup(
  pid: number | undefined,
  recorded: Promise<string> | undefined,
): Promise<void> {
  if (pid === undefined) return;

  if ((await stopProcessGroup(pid, agentStopGraceMs)) !== 'released')
    throw new Error(`Agent process group ${pid} did not stop`);

  if (!recorded) return;

  const record = await recorded.catch(() => {});

  if (record) await forgetProcessOwner(record);
}

function superviseAgent(
  child: AcpChild,
  recorded: Promise<string> | undefined,
): AcpProcess {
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

  let releasing: Promise<void> | undefined;

  const release = (): Promise<void> =>
    (releasing ??= releaseAgentGroup(child.pid, recorded));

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

function spawnAgentWrapper(cwd: string, token: string): AcpChild {
  const child = spawn(
    process.execPath,
    ['-e', agentProcessWrapper, '--', token],
    {
      cwd,
      env: { NODE_ENV: process.env.NODE_ENV },
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
    },
  );

  const { stdin, stdout, stderr } = child;

  if (stdin && stdout && stderr)
    return Object.assign(child, { stdin, stdout, stderr });

  child.kill('SIGKILL');
  throw new Error('Agent wrapper pipes are unavailable');
}

async function startWrappedAgent(
  child: AcpChild,
  recorded: Promise<string> | undefined,
  input: AgentCommand & { env: NodeJS.ProcessEnv },
): Promise<AcpProcess> {
  const agent = superviseAgent(child, recorded);

  try {
    await recorded;
    await new Promise<void>((resolve, reject) => {
      child.send(input, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  } catch (error) {
    await agent.terminate().catch(console.error);
    throw error;
  }

  return agent;
}

export async function launchAcpProcess(
  launch: AgentLaunch,
  runtimeDirectory?: string,
): Promise<AcpProcess> {
  const env = await agentEnvironment(launch);
  if (
    runtimeDirectory &&
    !launch.sessionAccess &&
    launch.registryId === vendorRegistryIds.pi
  ) {
    const directory = join(runtimeDirectory, 'cli', 'bin');
    writePiLauncher(directory);
    Object.assign(env, vendorSessionEnvironment(launch, directory, env));
  }

  if (!supportsProcessGroups)
    return observeDirectAgent(spawnAgent(launch, env));

  const token = randomUUID();
  const child = spawnAgentWrapper(launch.cwd, token);

  const recorded =
    runtimeDirectory !== undefined && child.pid !== undefined
      ? recordAgentOwner(runtimeDirectory, { pid: child.pid, token })
      : undefined;

  return startWrappedAgent(child, recorded, { ...agentCommand(launch), env });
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
