import { subagentItemOf } from '../../../../../mocks/subagent-rows.mocks';
import {
  recordedFeedMock,
  recordedUserMessage,
} from '../../../../lib/product/feed-message.mocks';
import { toFeedView } from '../../view/to-feed-view';
import { pages } from '../open-image-fixtures';
import type { FeedProps } from './feed';
import { feedArgs } from './paged-feed.mocks';

export const loadingEarlier = {
  ...feedArgs,
  items: feedArgs.items.filter(
    (item) => item.type === 'row' && item.row.sessionUpdate === 'agent_message',
  ),
  opensAtStart: true,
  loadingOlder: true,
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
    [{ ...prompt, content: pages.pages.images.map(({ image }) => image) }],
    snapshot,
  ).items,
  imageUrl: pages.pages.imageUrl,
} satisfies FeedProps;
