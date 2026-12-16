import type {
  AgentThought,
  SessionUpdate,
  ToolCallContent,
  ToolCallUpdate,
} from '@repo/contracts';
import { recordedFeedMocks } from '@repo/mocks/app';
import { describe, expect, it } from 'vitest';
import {
  commandRow,
  readRow,
  workMocks,
} from '../../../../mocks/feed-view.mocks';
import {
  commandEntry,
  isCutPreview,
  outputTail,
  transcriptParts,
} from './command-transcript';
import type { FeedActivity } from './feed-view';

function terminal(
  output: string,
  exitCode?: number,
): Extract<ToolCallContent, { type: 'terminal' }> {
  const block: Extract<ToolCallContent, { type: 'terminal' }> = {
    type: 'terminal',
    command: 'pnpm test',
    output,
  };

  if (exitCode !== undefined) block.exitStatus = { exitCode };

  return block;
}

const text = (value: string): ToolCallContent => ({
  type: 'content',
  content: { type: 'text', text: value },
});

const [recording] = workMocks;

if (!recording) throw new Error('Recorded catalog needs a work recording');

const recordedCommand = commandRow(recording.rows);

function call(overrides: Partial<ToolCallUpdate> = {}): ToolCallUpdate {
  return {
    ...recordedCommand,
    status: 'completed',
    rawInput: { command: 'pnpm test' },
    content: [],
    _meta: undefined,
    ...overrides,
  };
}

const isThought = (row: SessionUpdate): row is AgentThought =>
  row.sessionUpdate === 'agent_thought';

const recordedThought = recordedFeedMocks
  .flatMap((mock) => mock.rows)
  .find(isThought);

if (!recordedThought) throw new Error('Recorded catalog needs a thought');

const asActivity = (row: ToolCallUpdate): FeedActivity => ({
  type: 'tool_call',
  row,
});

describe('commandEntry', () => {
  it('reads the command and output from a terminal block', () => {
    const entry = commandEntry(call({ content: [terminal('ok\n', 0)] }));

    expect(entry).toMatchObject({
      command: 'pnpm test',
      output: 'ok\n',
      state: 'succeeded',
      exitCode: 0,
    });
  });

  it('reads output sent as text once, without a second Output block', () => {
    const entry = commandEntry(
      call({ content: [text('```console\nok\n```')] }),
    );

    expect(entry.output).toBe('ok');
    expect(entry.otherContent).toEqual([]);
  });

  it('keeps content that is not text for its own drawing', () => {
    const image: ToolCallContent = {
      type: 'content',
      content: {
        type: 'image',
        mimeType: 'image/png',
        blob: { blobId: 'image', mime: 'image/png', bytes: 1 },
      },
    };

    expect(commandEntry(call({ content: [image] })).otherContent).toEqual([
      image,
    ]);
  });

  it('waits while running with nothing printed, and runs once output arrives', () => {
    const waiting = call({ status: 'in_progress', content: [terminal('')] });
    const printing = call({ status: 'in_progress', content: [terminal('1')] });

    expect(commandEntry(waiting).state).toBe('waiting');
    expect(commandEntry(printing).state).toBe('running');
  });

  it('names a non-zero exit, a failure, a stop and an approval', () => {
    expect(commandEntry(call({ content: [terminal('', 2)] })).state).toBe(
      'failed',
    );
    expect(commandEntry(call({ status: 'failed' })).state).toBe('failed');
    expect(commandEntry(call({ status: 'cancelled' })).state).toBe('stopped');
    expect(commandEntry(call({ status: 'pending' }), true).state).toBe(
      'awaiting_approval',
    );
  });
});

it('keeps the Agent description apart from the command', () => {
  const described = call({ title: 'Run the Feed tests' });
  const plain = call({ title: 'pnpm test' });

  expect(commandEntry(described).description).toBe('Run the Feed tests');
  expect(commandEntry(plain).description).toBeUndefined();
});

describe('transcriptParts', () => {
  const first = call({ id: 'a', toolCallId: 'a' });
  const second = call({ id: 'b', toolCallId: 'b' });
  const read = readRow(recording.rows);

  it('joins consecutive commands into one transcript', () => {
    expect(transcriptParts([asActivity(first), asActivity(second)])).toEqual([
      {
        type: 'transcript',
        id: 'a',
        calls: [
          { type: 'tool_call', row: first },
          { type: 'tool_call', row: second },
        ],
      },
    ]);
  });

  it('lets a thought sit inside a transcript without splitting it', () => {
    const thought: FeedActivity = { type: 'thought', row: recordedThought };

    const parts = transcriptParts([
      asActivity(first),
      thought,
      asActivity(second),
    ]);

    expect(parts.map((part) => part.type)).toEqual(['transcript']);
    expect(parts[0]).toMatchObject({
      calls: [{ row: first }, { row: second }],
    });
  });

  it('splits commands on any other Tool call', () => {
    const parts = transcriptParts([
      asActivity(first),
      asActivity(read),
      asActivity(second),
    ]);

    expect(parts.map((part) => part.type)).toEqual([
      'transcript',
      'activity',
      'transcript',
    ]);
  });
});

describe('outputTail', () => {
  it('keeps short output whole', () => {
    expect(outputTail('a\nb\n', 3)).toEqual({ text: 'a\nb', hiddenLines: 0 });
  });

  it('keeps the last lines of long output and counts the rest', () => {
    expect(outputTail('1\n2\n3\n4\n5', 2)).toEqual({
      text: '4\n5',
      hiddenLines: 3,
    });
  });

  it('reads Windows line ends as one line end', () => {
    expect(outputTail('1\r\n2\r\n3\r\n', 2)).toEqual({
      text: '2\n3',
      hiddenLines: 1,
    });
  });
});

describe('isCutPreview', () => {
  it('knows the Server cut a long output to its ends', () => {
    expect(isCutPreview('head\n…\ntail')).toBe(true);
    expect(isCutPreview('all of it\n')).toBe(false);
  });
});
