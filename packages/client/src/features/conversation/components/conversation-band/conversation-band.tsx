import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import type * as React from 'react';
import { View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import { type BarPiece, barPiecesOf, barPieceStyleOf } from './band-bar-style';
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
import { type BandSources, useBandFrame } from './use-band-frame';

interface BarProps {
  index: number;
  left: number;
  scale: number;
  frame: SharedValue<BandFrame>;
}

// One piece of a bar, set on the UI thread from the shared frame.
function usePieceStyle(
  { index, frame, scale }: Pick<BarProps, 'index' | 'frame' | 'scale'>,
  piece: BarPiece,
): ReturnType<typeof useAnimatedStyle> {
  return useAnimatedStyle(
    () => barPieceStyleOf(piece, { frame: frame.get(), index, scale }),
    [frame, index, scale, piece],
  );
}

function Bar(props: BarProps): React.JSX.Element {
  const pieces = barPiecesOf(props.scale);

  return (
    <Animated.View
      testID="conversation-band-bar"
      // Android draws a view's opacity onto each child unless asked to draw the bar as one layer; the caps overlap the middle.
      needsOffscreenAlphaCompositing
      style={[pieces.box, { left: props.left }, usePieceStyle(props, 'bar')]}
    >
      <Animated.View style={[pieces.cap, usePieceStyle(props, 'topCap')]} />
      <Animated.View style={[pieces.middle, usePieceStyle(props, 'middle')]} />
      <Animated.View style={[pieces.cap, usePieceStyle(props, 'bottomCap')]} />
    </Animated.View>
  );
}

interface StripProps extends BandSources {
  state: BandState;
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

function Bars(props: BarsProps): React.JSX.Element {
  const { width, state, spectrum, scale, motion } = props;
  const layout = barLayoutOf(width);
  const frame = useBandFrame(state, layout.count, { spectrum, motion });

  return <>{barsOf(layout, frame, scale)}</>;
}

const miniScale = 0.5;

const miniBarCount = 5;

const miniWidth = (miniBarCount - 1) * barPitch + barWidth;

export interface MiniConversationBandProps extends BandSources {
  call: BandCall;
}

// The Session row gives the same band five bars in a fixed space beside the timer.
export function MiniConversationBand({
  call,
  spectrum,
  motion,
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
        motion={motion}
      />
    </View>
  );
}
