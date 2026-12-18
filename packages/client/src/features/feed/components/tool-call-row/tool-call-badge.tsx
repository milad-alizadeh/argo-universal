import type { ToolCallUpdate } from '@repo/contracts';
import { StatusWord } from '@repo/kit/primitives/content/code';
import { Text } from '@repo/kit/primitives/content/text';
import { useCollapsibleOpen } from '@repo/kit/primitives/layout/collapsible';
import type * as React from 'react';
import { View } from 'react-native';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import { spacedDuration } from '../../view/duration-text';
import { mcpToolSource } from '../../view/mcp-tool-source';

// Who serves the call and, while it runs, for how long: "Argo · 12 s".
function useBadgeWords(row: ToolCallUpdate): string {
  const duration = useToolCallDuration(row);
  const running = row.status === 'in_progress' ? duration : undefined;

  return [mcpToolSource(row)?.server, running && spacedDuration(running)]
    .filter(Boolean)
    .join(' · ');
}

// After a Tool call's title: who serves it, how long it has run, and, while folded, "Failed" in words beside the red icon.
export function ToolCallBadge({
  row,
}: {
  row: ToolCallUpdate;
}): React.JSX.Element | null {
  const open = useCollapsibleOpen();
  const words = useBadgeWords(row);
  // An open call says it failed in its body, so its header need not.
  const failed = row.status === 'failed' && !open;

  if (!words && !failed) return null;

  // The header's own gap is half the design's; the margin makes up the rest.
  return (
    <View className="ml-1 flex-row items-center gap-2">
      {words ? (
        <Text role="secondary" dimmed selectable={false}>
          {words}
        </Text>
      ) : null}
      {failed ? <StatusWord tone="danger">Failed</StatusWord> : null}
    </View>
  );
}
