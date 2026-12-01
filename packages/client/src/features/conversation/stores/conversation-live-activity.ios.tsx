import { Button, HStack, Image, Spacer, Text } from '@expo/ui/swift-ui';
import { padding } from '@expo/ui/swift-ui/modifiers';
import {
  addUserInteractionListener,
  createLiveActivity,
  type LiveActivity,
  type LiveActivityLayout,
} from 'expo-widgets';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { ConversationLiveActivityProps } from './conversation-live-activity';

interface ActivityProps {
  endTarget: string;
}

function layout({ endTarget }: ActivityProps): LiveActivityLayout {
  'widget';

  return {
    banner: (
      <HStack spacing={8} modifiers={[padding({ all: 12 })]}>
        <Image systemName="waveform" />
        <Text>Conversation</Text>
        <Spacer />
        <Button label="End" role="destructive" target={endTarget} />
      </HStack>
    ),
    compactLeading: <Image systemName="waveform" />,
    compactTrailing: <Image systemName="mic.fill" />,
    minimal: <Image systemName="waveform" />,
    expandedLeading: <Image systemName="waveform" />,
    expandedCenter: <Text>Conversation</Text>,
    expandedBottom: (
      <Button label="End" role="destructive" target={endTarget} />
    ),
  };
}

const name = 'ArgoConversation';

const activity = createLiveActivity(name, layout);

function dismiss(instance: LiveActivity<ActivityProps>): void {
  void instance.end('immediate').catch((error: Error): void => {
    console.error('Could not dismiss the Conversation Live Activity', error);
  });
}

export function ConversationLiveActivity({
  active,
  conversationId,
  end,
}: ConversationLiveActivityProps): null {
  const current = useRef<LiveActivity<ActivityProps> | null>(null);
  const endTarget = conversationId && `end:${conversationId}`;
  const endConversation = useEffectEvent(end);

  useEffect(() => {
    for (const instance of activity.getInstances()) dismiss(instance);
  }, []);

  useEffect(() => {
    if (!endTarget) return;

    const subscription = addUserInteractionListener((event) => {
      if (event.source === name && event.target === endTarget)
        endConversation();
    });

    return (): void => {
      subscription.remove();

      if (current.current) dismiss(current.current);

      current.current = null;
    };
  }, [endTarget]);

  useEffect(() => {
    if (!active || !endTarget || current.current) return;

    try {
      current.current = activity.start({ endTarget });
    } catch (error) {
      console.error('Could not start the Conversation Live Activity', error);
    }
  }, [active, endTarget]);

  return null;
}
