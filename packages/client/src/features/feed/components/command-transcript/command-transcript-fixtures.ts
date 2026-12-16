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
}

const recordedExit = (row: ToolCallUpdate): ToolCallContent | undefined =>
  row.content.find((block) => block.type === 'terminal');

// A recorded command given another command line and output, for states no recording holds.
function rewritten(
  row: ToolCallUpdate,
  { id, command, output }: Rewrite,
): ToolCallUpdate {
  const recorded = recordedExit(row);

  const exitStatus =
    recorded?.type === 'terminal' ? recorded.exitStatus : undefined;

  const argo = row._meta?.argo;

  return {
    ...row,
    // The recording's own description belongs to its own command.
    _meta: { ...row._meta, argo: argo && { ...argo, description: undefined } },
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

// Programs passed inline to an interpreter are coloured in their own language.
export const embeddedPrograms = {
  calls: [
    call(
      rewritten(completedCommand, {
        id: 'python-command',
        command: `python3 -c 'import json, sys; print(json.load(sys.stdin)["version"])' < package.json`,
        output: '0.42.1',
      }),
    ),
    call(
      rewritten(completedCommand, {
        id: 'node-command',
        command: `node -e "console.log(require('./package.json').name)"`,
        output: '@repo/client',
      }),
    ),
  ],
  initialOutputMode: 'expanded',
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
