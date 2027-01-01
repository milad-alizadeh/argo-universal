import type { AgentMessage as AgentMessageRow } from '@repo/contracts';
import type { MarkdownFenceRenderer } from '@repo/kit/primitives/content/markdown';
import { memo } from 'react';
import { FeedContent } from '../feed-content/feed-content';
import { pairsChartFence, renderChartFence } from './chart-fence';
import { renderCommandFence } from './command-fence';

// A fence is a Chart, a command the person may run, or the code it is written as.
const renderAgentFence: MarkdownFenceRenderer = (fence) =>
  renderChartFence(fence) ?? renderCommandFence(fence);

export interface AgentMessageProps {
  row: AgentMessageRow;
  // The Agent is writing into this message now, so it draws the caret.
  streaming?: boolean;
}

// An Agent message in full, as markdown on the Feed with no bubble.
export const AgentMessage = memo(function AgentMessage({
  row,
  streaming = false,
}: AgentMessageProps) {
  return (
    <FeedContent
      content={row.content}
      streaming={streaming}
      rowId={row.id}
      messageImageRowId={row.state === 'settled' ? row.id : undefined}
      renderFence={renderAgentFence}
      pairsFence={pairsChartFence}
    />
  );
});
