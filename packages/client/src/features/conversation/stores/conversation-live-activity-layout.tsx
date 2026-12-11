import {
  Button,
  Capsule,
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
  Animation,
  animation,
  background,
  buttonStyle,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
} from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityEnvironment, LiveActivityLayout } from 'expo-widgets';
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
export function conversationLiveActivityLayout(
  content: LiveActivityContent<ColorValue>,
  environment: LiveActivityEnvironment,
): LiveActivityLayout {
  'widget';

  const sizes = {
    circle: 44,
    gap: 10,
    inset: 20,
    caption: 12,
    title: 16,
    waveform: 20,
    microphone: 22,
    end: 20,
    compactWaveform: 17,
    compactMicrophone: 18,
  };

  /*
   * The wave is the system Now Playing waveform's shape, measured from Apple's footage of Music in the Dynamic Island:
   * six capsules 3 points wide, centred on one line, the tallest 20 points and a resting one a dot. Each update hands
   * new heights and the system eases every bar to its own. The Always-On display runs no animation, so it shows dots.
   */
  const wave = {
    width: 3,
    gap: 2.5,
    bars: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
  };

  const waveform = (look: Look, size: number): React.JSX.Element => (
    <HStack spacing={wave.gap} modifiers={[frame({ height: size })]}>
      {wave.bars.map((name, bar) => {
        const heard = content.wave[bar] ?? 0;
        const shown = environment.isLuminanceReduced ? 0 : heard;

        return (
          <Capsule
            key={name}
            modifiers={[
              foregroundStyle(look.waveform),
              frame({
                width: wave.width,
                height: wave.width + (size - wave.width) * shown,
              }),
              animation(
                Animation.easeInOut({ duration: content.waveStepSeconds }),
                shown,
              ),
            ]}
          />
        );
      })}
    </HStack>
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
