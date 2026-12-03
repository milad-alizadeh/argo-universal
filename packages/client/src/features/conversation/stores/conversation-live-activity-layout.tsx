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
  background,
  buttonStyle,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
} from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityLayout } from 'expo-widgets';
import type * as React from 'react';
import type { ColorValue } from 'react-native';
import type {
  LiveActivityContent,
  LiveActivityLook,
} from '../utils/conversation-live-activity-content';

// The island's look is plain colours and the Lock Screen's adapts to the appearance; both draw the same way.
type Look = LiveActivityLook<ColorValue>;

/*
 * Paper "A · Composer controls": the Composer's two circles, the mic beside End, in one row on the Dynamic Island and
 * the Lock Screen. Expo Widgets hands this function's source to the widget's own runtime, so every helper and size it
 * draws with sits inside it, and what changes with the call comes in `content`.
 */
// oxlint-disable-next-line max-lines-per-function -- expo-widgets copies only this function's source into the widget extension, so the whole layout and its helpers have to live in this one function; it can't be split.
export function conversationLiveActivityLayout(
  content: LiveActivityContent<ColorValue>,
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

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- expo-widgets runs this function's source on its own, so its helpers can't move out of it.
  const waveform = (look: Look, size: number): React.JSX.Element => (
    <Image systemName="waveform" size={size} color={look.waveform} />
  );

  const microphone = (look: Look, size: number): React.JSX.Element => (
    <Image
      systemName={content.microphoneSymbol}
      size={size}
      color={look.microphone}
    />
  );

  const circle = (
    button: { target: string; label: string },
    fill: ColorValue,
    glyph: React.JSX.Element,
  ): React.JSX.Element => (
    <Button
      target={button.target}
      modifiers={[buttonStyle('plain'), accessibilityLabel(button.label)]}
    >
      <ZStack
        modifiers={[frame({ width: sizes.circle, height: sizes.circle })]}
      >
        <Circle modifiers={[foregroundStyle(fill)]} />
        {glyph}
      </ZStack>
    </Button>
  );

  const words = (look: Look): React.JSX.Element => (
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
            lineLimit(1),
            fixedSize(),
          ]}
        >
          {content.title}
        </Text>
      </VStack>
    </HStack>
  );

  const controls = (look: Look): React.JSX.Element => (
    <HStack spacing={sizes.gap}>
      {circle(
        { target: content.microphoneTarget, label: content.microphoneLabel },
        look.microphoneCircle,
        microphone(look, sizes.microphone),
      )}
      {circle(
        { target: content.endTarget, label: 'End' },
        look.endCircle,
        <Image systemName="xmark" size={sizes.end} color={look.endGlyph} />,
      )}
    </HStack>
  );

  return {
    banner: (
      <HStack
        modifiers={[
          padding({ all: sizes.inset }),
          background(content.lockScreen.card),
        ]}
      >
        {words(content.lockScreen)}
        <Spacer />
        {controls(content.lockScreen)}
      </HStack>
    ),
    compactLeading: waveform(content.island, sizes.compactWaveform),
    compactTrailing: microphone(content.island, sizes.compactMicrophone),
    minimal: content.microphoneMuted
      ? microphone(content.island, sizes.compactMicrophone)
      : waveform(content.island, sizes.compactWaveform),
    expandedLeading: words(content.island),
    expandedTrailing: controls(content.island),
  };
}
