import { Text } from '@repo/kit/primitives/content/text';
import { PhonePill } from '@repo/kit/primitives/status/pill';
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

  return (
    <PhonePill
      testID="conversation-edge"
      accessible
      focusable
      role="group"
      accessibilityLabel={caption}
    >
      <Text role="control" tone={tone} aria-hidden>
        {caption}
      </Text>
    </PhonePill>
  );
}
