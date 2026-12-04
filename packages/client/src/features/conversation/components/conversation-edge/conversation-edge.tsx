import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import {
  conversationCaption,
  conversationCaptionTone,
  type EdgeCall,
} from './edge-status';

const web = Platform.OS === 'web';

export interface ConversationEdgeProps {
  call: EdgeCall;
  elapsed: string;
}

export function ConversationEdge(
  props: ConversationEdgeProps,
): React.JSX.Element {
  const caption = conversationCaption(props.call, props.elapsed);
  const tone = conversationCaptionTone(props.call);

  if (!web) {
    return (
      <View className="mt-2 min-h-6 shrink-0 items-center px-2 py-1">
        <Text
          testID="conversation-edge"
          accessible
          accessibilityLabel={caption}
          role="badge"
          tone={tone}
        >
          {caption}
        </Text>
      </View>
    );
  }

  // The clock is a label, not a control, so it draws as plain text with no pill. Even-width digits in a fixed minimum keep the controls beside it still as it ticks.
  return (
    <View className="min-w-12 items-center">
      <Text
        testID="conversation-edge"
        accessible
        accessibilityLabel={caption}
        role="control"
        tone={tone}
        tabularNumbers
      >
        {caption}
      </Text>
    </View>
  );
}
