import type { LiveHeader } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { FeedViewItem } from '../../view/feed-view';
import { isStreamingEntry, nextOfTurn, withLiveHeader } from './feed-entry';

const thought: LiveHeader = {
  text: 'Moving temp directory',
  source: { type: 'thought' },
  startedAt: 1_000,
};

const toolCallHeader: LiveHeader = {
  text: 'Creating empty config',
  source: { type: 'tool_call', toolCallId: 'tool-1' },
  startedAt: 1_000,
};

const openGroup: FeedViewItem = {
  type: 'group',
  id: 'group',
  title: 'Ran 11 commands, Read 11 files',
  state: 'open',
  items: [],
};

const delegatedRequest: FeedViewItem = {
  type: 'delegated',
  id: 'delegated-request',
  sourceSessionId: 'started-session',
  title: 'Reviewer',
  kind: 'permission',
  onOpen: () => {},
};

describe('withLiveHeader', () => {
  it('gives the newest open group the live header as its title', () => {
    expect(withLiveHeader([openGroup], thought)).toEqual([
      { ...openGroup, liveHeader: thought },
    ]);
  });

  // #1410: a settled group with the Turn still running says the live header, so the Feed never draws a second, different line.
  it('gives a settled group the live header as its title while the Turn runs', () => {
    const settled: FeedViewItem = { ...openGroup, state: 'settled' };

    expect(withLiveHeader([settled], thought)).toEqual([
      { ...settled, liveHeader: thought },
    ]);
  });

  it('keeps a retry its own line below a group', () => {
    const retry: LiveHeader = {
      text: 'Retrying in 5s',
      source: { type: 'retry' },
      startedAt: 1_000,
    };

    const settled: FeedViewItem = { ...openGroup, state: 'settled' };

    expect(withLiveHeader([settled], retry)).toEqual([
      settled,
      { type: 'live_header', liveHeader: retry, toolCall: undefined },
    ]);
    expect(withLiveHeader([openGroup], retry)).toEqual([
      openGroup,
      { type: 'live_header', liveHeader: retry, toolCall: undefined },
    ]);
  });

  it('titles a settled group with the same line the Session row shows', () => {
    const settled: FeedViewItem = { ...openGroup, state: 'settled' };

    expect(withLiveHeader([settled], toolCallHeader)).toEqual([
      { ...settled, liveHeader: toolCallHeader },
    ]);
  });

  // An open group is already titled by the Tool call running in it, which names the Agent's own Tool call; the Server's line would say less.
  it('leaves an open group titled by its own running Tool call', () => {
    expect(withLiveHeader([openGroup], toolCallHeader)).toEqual([openGroup]);
  });

  it('draws the live header as its own row after an Agent message', () => {
    const message: FeedViewItem = {
      type: 'row',
      row: {
        id: 'message-1',
        sessionId: 'session-1',
        turnId: 'turn-1',
        position: 1,
        revision: 1,
        state: 'settled',
        sessionUpdate: 'agent_message',
        messageId: 'message-1',
        content: [{ type: 'text', text: 'Done' }],
      },
    };

    expect(withLiveHeader([message], thought)).toEqual([
      message,
      { type: 'live_header', liveHeader: thought, toolCall: undefined },
    ]);
  });

  it('keeps delegated requests in the Feed after the Turn’s live header', () => {
    expect(withLiveHeader([openGroup, delegatedRequest], thought)).toEqual([
      { ...openGroup, liveHeader: thought },
      delegatedRequest,
    ]);
  });

  it('leaves an open group alone without a live header', () => {
    expect(withLiveHeader([openGroup], null)).toEqual([openGroup]);
  });
});

const message = (
  state: 'open' | 'settled',
  id = 'message-1',
): FeedViewItem => ({
  type: 'row',
  row: {
    id,
    sessionId: 'session-1',
    turnId: 'turn-1',
    position: 1,
    revision: 1,
    state,
    sessionUpdate: 'agent_message',
    messageId: id,
    content: [{ type: 'text', text: 'Done' }],
  },
});

describe('isStreamingEntry', () => {
  it('holds for an open message at the end of the Feed', () => {
    expect(isStreamingEntry(message('open'))).toBe(true);
  });

  it('keeps the caret when a delegated request follows the writing Agent', () => {
    expect(isStreamingEntry(message('open'), delegatedRequest)).toBe(true);
  });

  it('holds for an open message with only the live header after it', () => {
    expect(
      isStreamingEntry(message('open'), {
        type: 'live_header',
        liveHeader: thought,
      }),
    ).toBe(true);
  });

  // Every message of a running Turn stays open until the Turn ends, so a Turn of two messages drew two carets.
  it('does not hold for an open message with a newer message after it', () => {
    expect(
      isStreamingEntry(message('open'), message('open', 'message-2')),
    ).toBe(false);
  });

  it('does not hold for an open message with a Tool call group after it', () => {
    expect(isStreamingEntry(message('open'), openGroup)).toBe(false);
  });

  it('does not hold for a settled message', () => {
    expect(isStreamingEntry(message('settled'))).toBe(false);
  });

  it('holds while words are still being said on a Conversation', () => {
    expect(isStreamingEntry(said('person_transcript', true))).toBe(true);
    expect(isStreamingEntry(said('voice_transcript', true))).toBe(true);
  });

  it('does not hold for a transcript that has settled into the Feed', () => {
    expect(isStreamingEntry(said('person_transcript'))).toBe(false);
  });
});

type SpokenRow = Extract<FeedViewItem, { type: 'row' }>;

const said = (
  sessionUpdate: 'person_transcript' | 'voice_transcript',
  partial?: true,
): SpokenRow => {
  const entry: SpokenRow = {
    type: 'row',
    row: {
      id: `call-1:${sessionUpdate}`,
      sessionId: 'session-1',
      turnId: null,
      position: 2,
      revision: 2,
      state: 'open',
      sessionUpdate,
      messageId: sessionUpdate,
      content: [{ type: 'text', text: 'Both builds passed' }],
    },
  };

  if (partial) entry.partial = true;

  return entry;
};

describe('nextOfTurn', () => {
  // The voice reads an answer out while the Agent writes it, and its words are drawn after the answer.
  it('passes over words said on a Conversation', () => {
    const entries = [
      message('open'),
      said('voice_transcript'),
      said('person_transcript'),
    ];

    expect(nextOfTurn(entries, 0)).toBeUndefined();
    expect(isStreamingEntry(message('open'), nextOfTurn(entries, 0))).toBe(
      true,
    );
  });

  it('stops at what the Agent wrote after them', () => {
    const entries = [message('open'), said('voice_transcript'), openGroup];

    expect(nextOfTurn(entries, 0)).toBe(openGroup);
  });
});
