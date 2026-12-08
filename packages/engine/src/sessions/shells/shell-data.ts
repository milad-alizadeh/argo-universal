import type {
  CreateTerminalRequest,
  SessionNotification,
  ToolCallContent,
  TerminalExitStatus,
} from '@agentclientprotocol/sdk/unstable';
import type { Shell, ShellRecord } from '@repo/contracts';
import { isCommandLine } from './command-line';

type TerminalReference = Extract<ToolCallContent, { type: 'terminal' }>;

type ShellOrigin = Pick<
  ShellRecord,
  'sessionId' | 'toolCallId' | 'cwd' | 'startedAt' | 'description'
> & {
  // The command line as the Agent ran it, where `request` holds no argv to quote.
  command?: string;
};

// Display only: quotes an executable and argv; a whole command line shows as the Agent sent it.
const quoteArgument = (argument: string): string =>
  `'${argument.replaceAll("'", "'\\''")}'`;

const terminalCommand = (
  request: CreateTerminalRequest,
  cwd: string,
): string =>
  isCommandLine(request, cwd)
    ? request.command
    : [request.command, ...(request.args ?? [])].map(quoteArgument).join(' ');

export const shellFromTerminal = (
  request: CreateTerminalRequest,
  terminal: TerminalReference,
  origin: ShellOrigin,
): ShellRecord => ({
  ...origin,
  id: terminal.terminalId,
  command:
    origin.command ?? terminalCommand(request, request.cwd ?? origin.cwd),
  cwd: request.cwd ?? origin.cwd,
  status: 'running',
  exitCode: null,
  endedAt: null,
  outputBlobId: null,
});

// A Tool call settling or a Turn ending is not a terminal exit.
export const shellWithExit = (
  shell: ShellRecord,
  exit: { status: TerminalExitStatus; endedAt: number; stopped: boolean },
): ShellRecord => ({
  ...shell,
  status: exit.stopped ? 'stopped' : 'exited',
  exitCode: exit.status.exitCode ?? null,
  endedAt: exit.endedAt,
});

export const toShell = (
  { outputBlobId: _outputBlobId, ...shell }: ShellRecord,
  observation: { now: number; terminalAvailable: boolean },
): Shell => ({
  ...shell,
  durationMs: (shell.endedAt ?? observation.now) - shell.startedAt,
  canStop: shell.status === 'running' && observation.terminalAvailable,
});

export const terminalReferences = (
  update: SessionNotification['update'],
): { toolCallId: string; terminalId: string }[] => {
  if (!('toolCallId' in update)) return [];

  return terminalIds(update.content ?? []).map((terminalId) => ({
    toolCallId: update.toolCallId,
    terminalId,
  }));
};

const terminalIds = (content: ToolCallContent[]): string[] =>
  content.flatMap((entry) =>
    entry.type === 'terminal' ? [entry.terminalId] : [],
  );
