import { subagentItemOf } from '../../../../../mocks/subagent-rows.mocks';
import { toFeedView } from '../../view/to-feed-view';
import type { FeedProps } from './feed';
import { arrivingRow, longSnapshot, longTail } from './feed.mocks';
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

export const openingAppend = {
  ...feedArgs,
  items: toFeedView(
    [
      ...longTail,
      {
        ...arrivingRow,
        content: [{ type: 'text', text: 'Agent message appended on opening.' }],
      },
    ],
    { ...longSnapshot, maxRevision: arrivingRow.revision },
  ).items,
} satisfies FeedProps;
