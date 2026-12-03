import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import { edgeLookOf, type EdgeLook, type EdgeCall } from './edge-status';

export interface ConversationEdgeProps {
  call: EdgeCall;
  elapsed: string;
}

// The timer waits until the call connects; its digits are tabular, so it does not shift the label as it counts.
function Timer({ elapsed }: { elapsed: string }): React.JSX.Element {
  return (
    <View className="tabular-nums">
      <Text role="secondary" tone="muted">
        {elapsed}
      </Text>
    </View>
  );
}

// Keep the status and timer aligned to the end of the Composer edge.
interface LabelProps {
  look: EdgeLook;
  elapsed: string;
  showStateLabel: boolean;
}

function StatusLabel({
  look,
  elapsed,
  showStateLabel,
}: LabelProps): React.JSX.Element {
  return (
    <View
      testID="conversation-edge-label"
      className="ml-4 shrink-0 flex-row items-baseline gap-1.25"
    >
      {showStateLabel && (
        <Text role="badge" tone={look.tone}>
          {look.label}
        </Text>
      )}
      {look.timer && <Timer elapsed={elapsed} />}
    </View>
  );
}

const rowClass = 'h-11 w-full flex-row items-center px-4 pt-2.5';

export function ConversationEdge(
  props: ConversationEdgeProps,
): React.JSX.Element {
  const look = edgeLookOf(props.call);
  const wide = useContentWide();

  return (
    <View testID="conversation-edge" className={rowClass}>
      <View
        aria-hidden={wide}
        accessible={!wide}
        accessibilityRole={wide ? undefined : 'image'}
        accessibilityLabel={wide ? undefined : look.label}
        className="min-w-0 flex-1"
        style={{ height: 36 }}
      />
      {(wide || look.timer) && (
        <StatusLabel
          look={look}
          elapsed={props.elapsed}
          showStateLabel={wide}
        />
      )}
    </View>
  );
}
