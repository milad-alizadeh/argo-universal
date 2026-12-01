import { subagentItemOf } from '../../../../../mocks/subagent-rows.mocks';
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
