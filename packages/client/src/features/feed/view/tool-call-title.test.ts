import type { ToolCallUpdate } from '@repo/contracts';
import { recordedFeedMocks } from '@repo/mocks/app';
import { describe, expect, it } from 'vitest';
import { toolCallTitle } from './tool-call-title';

const recorded = recordedFeedMocks
  .flatMap((mock) => mock.rows)
  .find(
    (row) => row.sessionUpdate === 'tool_call_update' && row.kind === 'execute',
  );

if (recorded?.sessionUpdate !== 'tool_call_update')
  throw new Error('Recording needs a command');

const description = 'Run the tests';

const terminal = {
  type: 'terminal' as const,
  command: 'pnpm test',
  output: '',
};

const command = (change: Partial<ToolCallUpdate>): ToolCallUpdate => ({
  ...recorded,
  status: 'in_progress',
  content: [terminal],
  _meta: undefined,
  ...change,
});

// claude-agent-acp's shape for a command with no description: titled by its command line, sent as raw input.
const sentAsLine = (
  line: string,
  change: Partial<ToolCallUpdate> = {},
): ToolCallUpdate =>
  command({ content: [], rawInput: { command: line }, title: line, ...change });

// The title a group draws for the command line.
const shown = (line: string): string =>
  toolCallTitle(sentAsLine(line), false, true);

describe('toolCallTitle for a command', () => {
  it.each([
    { title: 'Terminal', expected: description },
    { title: 'pnpm test', expected: description },
  ])('is the description over the title "$title"', ({ title, expected }) => {
    const row = command({ title, _meta: { argo: { description: expected } } });

    expect(toolCallTitle(row)).toBe(expected);
  });

  it.each(['Terminal', 'pnpm test', ''])(
    'is Running command while the title "%s" is no description',
    (title) => {
      expect(toolCallTitle(command({ title }))).toBe('Running command');
    },
  );

  it('is Ran command once such a command settles', () => {
    const row = command({ title: 'Terminal', status: 'completed' });

    expect(toolCallTitle(row)).toBe('Ran command');
  });

  it('is a title that says more than the command', () => {
    expect(toolCallTitle(command({ title: description }))).toBe(description);
  });

  it('keeps a multi-line title to its first line', () => {
    const title = 'Execute `set -euo pipefail\ncd "$HOME"';

    expect(toolCallTitle(command({ title }))).toBe(
      'Execute `set -euo pipefail',
    );
  });

  it('is the description while awaiting approval', () => {
    const row = command({
      title: 'Terminal',
      _meta: { argo: { description: description } },
    });

    expect(toolCallTitle(row, true)).toBe(description);
  });
});

describe('toolCallTitle for a command sent only as raw input', () => {
  const line = 'ls packages; grep -rn subagent packages/client/src';

  it('is no title of its own when the title is the command line', () => {
    const row = sentAsLine(line, { status: 'completed' });

    expect(toolCallTitle(row)).toBe('Ran command');
  });

  it('shows the command line in a group', () => {
    expect(shown(line)).toBe(line);
  });
});

describe('toolCallTitle for a command that opens by changing directory', () => {
  it.each([
    [
      'cd /Users/someone/.argo/worktrees/30ec09b7/golden; ls packages',
      'ls packages',
    ],
    ['cd /repo && pnpm test', 'pnpm test'],
    ['cd "/a path/with spaces" && git status', 'git status'],
    ["cd '/quoted' ;  rg subagent", 'rg subagent'],
  ])('leaves out the cd in "%s"', (line, expected) => {
    expect(shown(line)).toBe(expected);
  });

  it.each([
    'cd /repo',
    'cd /repo || exit 1',
    'echo cd /repo && ls',
    'cd packages/engine && pnpm test',
    'cd - ; ls',
  ])('keeps "%s" whole', (line) => {
    expect(shown(line)).toBe(line);
  });
});
