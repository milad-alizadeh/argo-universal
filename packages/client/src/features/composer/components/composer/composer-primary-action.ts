import type { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { playSessionHaptic } from '../../../../lib/product/haptics/session-haptics';
import { sendsToQueue } from './composer-conditions';
import type { SendLayout } from './composer-toolbar-types';
import type { ComposerConversation } from './composer-types';

export const endButtonId = 'composer-end';

export const conversationButtonId = 'composer-conversation';

type IconButtonProps = React.ComponentProps<typeof IconButton>;

type PrimaryAction = (layout: SendLayout, phone: boolean) => IconButtonProps;

function conversationGlyph(
  ending: boolean,
  crossfade: boolean,
): Pick<IconButtonProps, 'icon' | 'alternateIcon'> {
  if (!crossfade) return { icon: ending ? 'close' : 'voice-bars' };

  return {
    icon: 'voice-bars',
    alternateIcon: { name: 'close', visible: ending },
  };
}

function sendAction(layout: SendLayout): IconButtonProps {
  const queue = sendsToQueue(layout.props);

  return {
    accessibilityLabel: queue ? 'Queue' : 'Send',
    icon: 'arrow-up',
    glassTint: queue ? undefined : 'dark',
    disabled: layout.sendState !== 'ready',
    onPress: layout.send,
  };
}

function endAction(layout: SendLayout, crossfade: boolean): IconButtonProps {
  return {
    accessibilityLabel: 'End',
    testID: endButtonId,
    ...conversationGlyph(true, crossfade),
    onPress: (): void => endOf(layout.props.conversation)?.(),
  };
}

// While the call connects End is already there, and breathes until it connects; pressing it still hangs up.
const connectingAction = (
  layout: SendLayout,
  crossfade: boolean,
): IconButtonProps => ({
  ...endAction(layout, crossfade),
  pending: true,
  'aria-busy': true,
});

// End belongs to a call connecting or connected here.
const endOf = (
  conversation: ComposerConversation | undefined,
): (() => void) | undefined =>
  conversation && 'onEnd' in conversation ? conversation.onEnd : undefined;

const startOf = (
  conversation: ComposerConversation | undefined,
): (() => void) | undefined =>
  conversation?.kind === 'start' ? conversation.onStart : undefined;

function stopButtonAction(layout: Pick<SendLayout, 'props'>): IconButtonProps {
  const { onStopSending, onStop, disabled, haptic } = layout.props;

  return {
    accessibilityLabel: 'Stop',
    icon: 'cancelled',
    disabled: onStopSending ? false : disabled,
    onPress: (): void => {
      const stop = onStopSending ?? onStop;

      if (!stop) return;

      (haptic ?? playSessionHaptic)('stop');
      stop();
    },
  };
}

// Option B of the Conversation page's button states: Send's circle with the voice bars, which starts a call.
function conversationAction(
  layout: SendLayout,
  crossfade: boolean,
): IconButtonProps {
  return {
    accessibilityLabel: 'Start Conversation',
    testID: conversationButtonId,
    ...conversationGlyph(false, crossfade),
    onPress: (): void => startOf(layout.props.conversation)?.(),
  };
}

const primaryActions: Record<SendLayout['sendState'], PrimaryAction> = {
  stop: stopButtonAction,
  end: endAction,
  connecting: connectingAction,
  ready: sendAction,
  sending: sendAction,
  blocked: sendAction,
  conversation: conversationAction,
};

export const sendButtonAction = (
  layout: SendLayout,
  phone: boolean,
): IconButtonProps => primaryActions[layout.sendState](layout, phone);
