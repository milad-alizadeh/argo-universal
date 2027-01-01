import type { ToolCallContent, ToolCallUpdate } from '@repo/contracts';
import type { FeedToolCall } from '../../view/feed-view';
import {
  commandNow,
  completedCommand,
  failedCommand,
  longOutputCommand,
  runningCommand,
  stoppedCommand,
} from '../tool-call.mocks';
import type { CommandTranscriptProps } from './command-transcript';

const call = (row: ToolCallUpdate): FeedToolCall => ({
  type: 'tool_call',
  row,
});

interface Rewrite {
  id: string;
  command: string;
  output: string;
  // How long the command ran, when the story shows its duration.
  seconds?: number;
  exitCode?: number;
}

type ArgoMeta = NonNullable<NonNullable<ToolCallUpdate['_meta']>['argo']>;

// A run of `seconds` ending at the recording's own end, or at its start when it has none.
function ranFor(argo: ArgoMeta, seconds: number | undefined): ArgoMeta {
  if (seconds === undefined || argo.startedAt === undefined) return argo;
  const endedAt = argo.endedAt ?? argo.startedAt;

  return { ...argo, startedAt: endedAt - seconds * 1000, endedAt };
}

const recordedExit = (row: ToolCallUpdate): ToolCallContent | undefined =>
  row.content.find((block) => block.type === 'terminal');

// A recorded command given another command line and output, for states no recording holds.
function rewritten(
  row: ToolCallUpdate,
  { id, command, output, seconds, exitCode }: Rewrite,
): ToolCallUpdate {
  const recorded = recordedExit(row);

  const recordedStatus =
    recorded?.type === 'terminal' ? recorded.exitStatus : undefined;

  const exitStatus =
    exitCode === undefined ? recordedStatus : { ...recordedStatus, exitCode };

  const argo = row._meta?.argo;

  return {
    ...row,
    // The recording's own description belongs to its own command.
    _meta: {
      ...row._meta,
      argo: argo && { ...ranFor(argo, seconds), description: undefined },
    },
    id,
    toolCallId: id,
    title: command,
    rawInput: { command },
    content: [{ type: 'terminal', command, output, exitStatus }],
  };
}

const numberedLines = (count: number): string =>
  Array.from({ length: count }, (_, at) => `line ${at + 1} of ${count}`).join(
    '\n',
  );

// Three settled commands in a row, one failed: Compact shows their lines alone.
export const settledCommands = {
  calls: [completedCommand, longOutputCommand, failedCommand].map(call),
  now: commandNow,
} satisfies CommandTranscriptProps;

// The same commands with what each printed under it.
export const expandedCommands = {
  ...settledCommands,
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;

// A command still printing: its last lines show under it as they arrive.
export const runningCommandTranscript = {
  calls: [
    call(
      rewritten(runningCommand, {
        id: 'running-command',
        command: 'pnpm vitest run src/features/feed --reporter=dot',
        output:
          ' RUN  v3.2.4 packages/client\n ·························\n ··········×···',
      }),
    ),
  ],
  now: commandNow,
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;

// Running with nothing printed yet, as every command of an Agent that sends output only at the end.
export const waitingCommand = {
  calls: [
    call(
      rewritten(runningCommand, {
        id: 'waiting-command',
        command: 'pnpm vitest run src/features/feed',
        output: '',
      }),
    ),
  ],
  now: commandNow,
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;

// The Agent waits for the person to allow the command.
export const awaitingApprovalCommand = {
  calls: [
    {
      ...call({
        ...rewritten(runningCommand, {
          id: 'approval-command',
          command:
            'rm -rf node_modules/.cache && pnpm install --frozen-lockfile',
          output: '',
        }),
        status: 'pending',
      }),
      awaitingApproval: true,
    },
  ],
} satisfies CommandTranscriptProps;

export const stoppedCommandTranscript = {
  calls: [call(stoppedCommand)],
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;

const longCommandLine =
  "git log --since='2 weeks ago' --pretty=format:'%h %an %s' -- packages/client/src/features/feed packages/client/src/lib/product | awk '{ print $1 }' | sort | uniq -c | sort -rn | head -20";

// A command longer than the line wraps whole under its prompt; nothing is cut.
export const longCommand = {
  calls: [
    call(
      rewritten(completedCommand, {
        id: 'long-command',
        command: longCommandLine,
        output: '  12 a1b2c3d',
      }),
    ),
  ],
} satisfies CommandTranscriptProps;

// A failed test run piped through tail, then a passing check: each command's name takes the accent, nothing else does.
export const failedTestRun = {
  calls: [
    call(
      rewritten(failedCommand, {
        id: 'test-run',
        command:
          'pnpm --filter @repo/client exec vitest run src/feed --reporter=dot 2>&1 | tail -20',
        output: [
          'src/feed/view/tool-call-title.test.ts (12 tests | 1 failed) 48ms',
          '× names an Argo Operation by its human name',
          'FAIL src/feed/view/tool-call-title.test.ts > names an Argo Operation by its human name',
          "AssertionError: expected 'operation_run' to be 'Lease Simulator device'",
          'Test Files 1 failed | 41 passed (42)',
          'Tests 1 failed | 386 passed (387)',
        ].join('\n'),
        seconds: 6.8,
        exitCode: 1,
      }),
    ),
  ],
  initialOutputMode: 'expanded',
  now: commandNow,
} satisfies CommandTranscriptProps;

// A check that passed, folded: its line and duration only.
export const passedTypecheck = {
  calls: [
    call(
      rewritten(completedCommand, {
        id: 'typecheck',
        command: 'pnpm --filter @repo/kit typecheck',
        output: '',
        seconds: 3.9,
      }),
    ),
  ],
  now: commandNow,
} satisfies CommandTranscriptProps;

// Output far longer than the preview: the last lines show, with how many came before.
export const longOutput = {
  calls: [
    call(
      rewritten(completedCommand, {
        id: 'long-output',
        command: 'pnpm vitest run --reporter=verbose',
        output: numberedLines(240),
      }),
    ),
  ],
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;

// A burst of commands, as an Agent checking a repository sends them.
export const commandBurst = {
  calls: [
    'git status --short',
    'git diff --stat',
    'rg -n "useDisclosureOpen" packages/client/src',
    'pnpm tsc --noEmit -p packages/client',
    'pnpm vitest run src/features/feed/view',
    'ls packages/client/src/features/feed/components',
    'cat package.json | head -20',
    'git log --oneline -5',
    'node --version',
    'pnpm --version',
    'du -sh node_modules',
    'git branch --show-current',
  ].map((command, at) =>
    call(
      rewritten(completedCommand, {
        id: `burst-${at}`,
        command: command,
        output: `${command}: ok`,
      }),
    ),
  ),
} satisfies CommandTranscriptProps;

// A command the person pressed Play on in an Agent's message: the same card, saying who ran it.
function ranByPerson(row: ToolCallUpdate): ToolCallUpdate {
  return {
    ...row,
    _meta: { ...row._meta, argo: { ...row._meta?.argo, ranByPerson: true } },
  };
}

export const personRunCommand = {
  calls: [
    call(
      ranByPerson(
        rewritten(completedCommand, {
          id: 'person-run',
          command: 'git status',
          output: 'On branch main\nnothing to commit, working tree clean',
          seconds: 0.4,
        }),
      ),
    ),
  ],
  now: commandNow,
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;

// The same command while it is still running, just after the press.
export const personRunCommandRunning = {
  calls: [call(ranByPerson(runningCommand))],
  now: commandNow,
  initialOutputMode: 'expanded',
} satisfies CommandTranscriptProps;
