import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import type * as React from 'react';
import { View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import type { SpectrumSource } from '../../types/conversation-connection';
import type { BandFrame } from './band-frame';
import {
  type BarLayout,
  barLayoutOf,
  barLeft,
  barPitch,
  barWidth,
  stripHeight,
} from './band-layout';
import type { BandState } from './band-motion';
import { bandStateOf, type BandCall } from './band-state';
import { useBandFrame } from './use-band-frame';

interface BarProps {
  index: number;
  left: number;
  scale: number;
  frame: SharedValue<BandFrame>;
}

// A bar's height and colour, set on the UI thread from the shared frame.
function useBarStyle({
  index,
  frame,
  scale,
}: Pick<BarProps, 'index' | 'frame' | 'scale'>): ReturnType<
  typeof useAnimatedStyle
> {
  return useAnimatedStyle(() => {
    const height = frame.get().heights[index] ?? barWidth;

    return {
      height: height * scale,
      top: ((stripHeight - height) * scale) / 2,
      backgroundColor: frame.get().fills[index],
    };
  }, [frame, index, scale]);
}

function Bar(props: BarProps): React.JSX.Element {
  const width = barWidth * props.scale;

  return (
    <Animated.View
      testID="conversation-band-bar"
      style={[
        {
          position: 'absolute',
          left: props.left,
          width,
          borderRadius: width / 2,
        },
        useBarStyle(props),
      ]}
    />
  );
}

interface StripProps {
  state: BandState;
  spectrum?: SpectrumSource;
}

interface BarsProps extends StripProps {
  width: number;
  scale: number;
}

const barsOf = (
  layout: BarLayout,
  frame: SharedValue<BandFrame>,
  scale: number,
): React.JSX.Element[] =>
  Array.from({ length: layout.count }, (_, index) => (
    <Bar
      key={index}
      index={index}
      left={barLeft(index, layout) * scale}
      scale={scale}
      frame={frame}
    />
  ));

function Bars({ width, state, spectrum, scale }: BarsProps): React.JSX.Element {
  const layout = barLayoutOf(width);

  return (
    <>{barsOf(layout, useBandFrame(state, layout.count, spectrum), scale)}</>
  );
}

const miniScale = 0.5;

const miniBarCount = 5;

const miniWidth = (miniBarCount - 1) * barPitch + barWidth;

export interface MiniConversationBandProps {
  call: BandCall;
  spectrum?: SpectrumSource;
}

// The Session row gives the same band five bars in a fixed space beside the timer.
export function MiniConversationBand({
  call,
  spectrum,
}: MiniConversationBandProps): React.JSX.Element {
  return (
    <View
      aria-hidden
      style={{ width: miniWidth * miniScale, height: stripHeight * miniScale }}
    >
      <Bars
        width={miniWidth}
        scale={miniScale}
        state={bandStateOf(call)}
        spectrum={spectrum}
      />
    </View>
  );
}
