import {
  Button,
  Circle,
  HStack,
  Image,
  Spacer,
  Text,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  activityBackgroundTint,
  buttonStyle,
  font,
  foregroundStyle,
  frame,
  opacity,
  padding,
} from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityEnvironment, LiveActivityLayout } from 'expo-widgets';
import type * as React from 'react';
import type {
  LiveActivityContent,
  LiveActivityLook,
} from '../utils/conversation-live-activity-content';

/*
 * Paper "A · Composer controls": the Composer's two circles, the mic beside End, in one row on the Dynamic Island and
 * the Lock Screen. Expo Widgets hands this function's source to the widget's own runtime, so every helper and size it
 * draws with sits inside it, and what changes with the call comes in `content`.
 */
export function conversationLiveActivityLayout(
  content: LiveActivityContent,
  environment: LiveActivityEnvironment,
): LiveActivityLayout {
  'widget';

  const sizes = {
    circle: 44,
    gap: 10,
    inset: 20,
    caption: 12,
    title: 16,
    waveform: 18,
    microphone: 17,
    end: 16,
    compactWaveform: 16,
    compactMicrophone: 15,
  };

  // The Dynamic Island is black whatever the appearance, so it always takes the dark look.
  const island = content.dark;

  const lockScreen =
    environment.colorScheme === 'dark' ? content.dark : content.light;

  const waveform = (
    look: LiveActivityLook,
    size: number,
  ): React.JSX.Element => (
    <Image systemName="waveform" size={size} color={look.waveform} />
  );

  const microphone = (
    look: LiveActivityLook,
    size: number,
  ): React.JSX.Element => (
    <Image
      systemName={content.microphoneSymbol}
      size={size}
      color={look.microphone}
    />
  );

  const circle = (
    button: { target: string; label: string },
    fill: { color: string; strength: number },
    glyph: React.JSX.Element,
  ): React.JSX.Element => (
    <Button
      target={button.target}
      modifiers={[buttonStyle('plain'), accessibilityLabel(button.label)]}
    >
      <ZStack
        modifiers={[frame({ width: sizes.circle, height: sizes.circle })]}
      >
        <Circle
          modifiers={[foregroundStyle(fill.color), opacity(fill.strength)]}
        />
        {glyph}
      </ZStack>
    </Button>
  );

  const words = (look: LiveActivityLook): React.JSX.Element => (
    <HStack spacing={sizes.gap}>
      {waveform(look, sizes.waveform)}
      <VStack alignment="leading" spacing={0}>
        <Text
          modifiers={[
            font({ size: sizes.caption, weight: 'medium' }),
            foregroundStyle(look.caption),
          ]}
        >
          Argo
        </Text>
        <Text
          modifiers={[
            font({ size: sizes.title, weight: 'semibold' }),
            foregroundStyle(look.title),
          ]}
        >
          {content.title}
        </Text>
      </VStack>
    </HStack>
  );

  const controls = (look: LiveActivityLook): React.JSX.Element => (
    <HStack spacing={sizes.gap}>
      {circle(
        { target: content.microphoneTarget, label: content.microphoneLabel },
        { color: look.microphoneCircle, strength: look.microphoneWash },
        microphone(look, sizes.microphone),
      )}
      {circle(
        { target: content.endTarget, label: 'End' },
        { color: look.endCircle, strength: 1 },
        <Image systemName="xmark" size={sizes.end} color={look.endGlyph} />,
      )}
    </HStack>
  );

  return {
    banner: (
      <HStack
        modifiers={[
          padding({ all: sizes.inset }),
          activityBackgroundTint(lockScreen.card),
        ]}
      >
        {words(lockScreen)}
        <Spacer />
        {controls(lockScreen)}
      </HStack>
    ),
    compactLeading: waveform(island, sizes.compactWaveform),
    compactTrailing: microphone(island, sizes.compactMicrophone),
    minimal: content.microphoneMuted
      ? microphone(island, sizes.compactMicrophone)
      : waveform(island, sizes.compactWaveform),
    expandedLeading: words(island),
    expandedTrailing: controls(island),
  };
}
