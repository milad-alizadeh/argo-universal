import type { SessionUpdate } from '@repo/contracts';
import { operationFeedRowId } from '@repo/contracts/operations';
import { subagentItemOf } from '../../../../../mocks/subagent-rows.mocks';
import {
  recordedAgentMessage,
  recordedFeedMock,
  recordedUserMessage,
} from '../../../../lib/product/feed-message.mocks';
import { call } from '../../view/feed-row-facts.mocks';
import { toFeedView } from '../../view/to-feed-view';
import { pages } from '../open-image-fixtures';
import { startedSessionFixtures } from '../started-sessions/started-session-rows-fixtures';
import type { FeedProps } from './feed';
import { longSnapshot } from './feed.mocks';
import { feedArgs } from './paged-feed.mocks';

export const loadingEarlier = {
  ...feedArgs,
  items: feedArgs.items.filter(
    (item) => item.type === 'row' && item.row.sessionUpdate === 'agent_message',
  ),
  opensAtStart: true,
  loadingOlder: true,
} satisfies FeedProps;

// The Long Feed's Tool call groups on their own, so their headers stand one under another.
export const toolCalls = {
  ...feedArgs,
  items: feedArgs.items.filter((item) => item.type === 'group'),
} satisfies FeedProps;

export const subagentActions = {
  ...feedArgs,
  items: [
    subagentItemOf('started'),
    subagentItemOf('messaged'),
    subagentItemOf('replied'),
  ],
} satisfies FeedProps;

const { snapshot } = recordedFeedMock('agent-1', 'markdown-answer');

const prompt = recordedUserMessage('agent-1', 'image-prompt');

export const messageWithThreeImages = {
  ...feedArgs,
  items: toFeedView(
    [
      {
        ...prompt,
        content: pages.pages.images.flatMap((page) =>
          'image' in page ? [page.image] : [],
        ),
      },
    ],
    snapshot,
  ).items,
  imageUrl: pages.pages.imageUrl,
} satisfies FeedProps;

interface Said {
  id: string;
  position: number;
  text: string;
}

// A recorded message saying other words, in the Turn that starts the Sessions.
const said = <Row extends { id: string; content: unknown }>(
  row: Row,
  { id, position, text }: Said,
): Row => ({
  ...row,
  id,
  position,
  turnId: startTurn,
  content: [{ type: 'text', text }],
});

const startTurn = 'start-turn';

const startPrompt = recordedUserMessage('agent-2', 'edit-and-command');

const reply = recordedAgentMessage('agent-2', 'edit-and-command');

// The Engine's rows for the Agent's four `session.new` calls, each naming the Session it started.
const startRows = startedSessionFixtures.map(({ session }, n): SessionUpdate =>
  call({
    id: operationFeedRowId(`start-${n}`),
    toolCallId: `start-${n}`,
    turnId: startTurn,
    position: 3 + n,
    name: 'session.new',
    title: 'Start Session',
    kind: 'other',
    state: 'settled',
    status: 'completed',
    rawInput: { prompt: [{ type: 'text', text: session.title }] },
    rawOutput: { sessionId: session.sessionId },
  }),
);

// The Agent splits a request across four Sessions, between its two messages.
export const startedSessions = {
  ...feedArgs,
  items: toFeedView(
    [
      said(startPrompt, {
        id: 'prompt',
        position: 1,
        text: 'Split the Feed fixes into Sessions',
      }),
      said(reply, {
        id: 'before',
        position: 2,
        text: 'Started four Sessions, one per fix.',
      }),
      ...startRows,
      said(reply, {
        id: 'after',
        position: 9,
        text: 'I’ll report back as each one lands.',
      }),
    ],
    longSnapshot,
  ).items,
} satisfies FeedProps;
