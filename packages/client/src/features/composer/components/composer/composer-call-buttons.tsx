import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type { JSX } from 'react';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import type { CardLayout } from './composer-card-types';
import {
  composerFieldControlSize,
  conversationControlFadeDuration,
} from './composer-control-sizes';
import { ComposerCallPointer } from './composer-conversation-pointer';
import { microphoneOf, speakerOf } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import type {
  ComposerConversation,
  ComposerConversationMutes,
} from './composer-types';

interface CallButtonsProps {
  platform: 'ios' | 'android';
  conversation: ComposerConversation | undefined;
  layout: CardLayout;
  diameter: number;
  gap: number;
}

const enter = FadeIn.duration(conversationControlFadeDuration).reduceMotion(
  ReduceMotion.Never,
);

export function CallButtons({
  platform,
  conversation,
  layout,
  diameter,
  gap,
}: CallButtonsProps): JSX.Element {
  const insetCircle = {
    diameter:
      platform === 'android' && conversation?.kind === 'start'
        ? composerFieldControlSize.diameter
        : diameter,
    hitSize: diameter,
    material: platform === 'ios' ? 'clear' : 'solid',
  } as const;

  return (
    <Animated.View
      entering={enter}
      pointerEvents="box-none"
      className="shrink-0 flex-row items-center"
      style={{ columnGap: gap }}
    >
      {conversation?.kind === 'connected' && (
        <CallMutes
          platform={platform}
          diameter={diameter}
          wide={layout.wide}
          mutes={conversation.mutes}
        />
      )}
      {layout.callPointer ? (
        <ComposerCallPointer
          elsewhere={layout.callPointer}
          inset
          insetCircle={insetCircle}
        />
      ) : (
        <IconButton
          {...sendButtonAction(layout, false)}
          size={platform === 'ios' ? 'sm' : 'md'}
          insetCircle={insetCircle}
        />
      )}
    </Animated.View>
  );
}

function CallMutes({
  platform,
  diameter,
  wide,
  mutes,
}: Pick<CallButtonsProps, 'platform' | 'diameter'> & {
  wide: boolean;
  mutes: ComposerConversationMutes;
}): JSX.Element {
  return (
    <>
      <ConversationMute
        platform={platform}
        diameter={diameter}
        control={microphoneOf(mutes)}
      />
      {platform === 'ios' && wide && (
        <ConversationMute
          platform={platform}
          diameter={diameter}
          control={speakerOf(mutes)}
        />
      )}
    </>
  );
}

function ConversationMute({
  platform,
  diameter,
  control,
}: {
  platform: CallButtonsProps['platform'];
  diameter: number;
  control: ReturnType<typeof microphoneOf>;
}): JSX.Element {
  const glass = platform === 'ios';
  const androidMaterial = control.muted ? 'solid-danger' : 'tonal';

  return (
    <IconButton
      accessibilityLabel={control.label}
      accessibilityState={{ selected: control.muted }}
      testID={control.id}
      icon={control.icon}
      size={glass ? 'sm' : 'md'}
      danger={glass && control.muted}
      onPress={control.onPress}
      insetCircle={{
        diameter,
        hitSize: diameter,
        material: glass ? 'clear' : androidMaterial,
      }}
    />
  );
}
