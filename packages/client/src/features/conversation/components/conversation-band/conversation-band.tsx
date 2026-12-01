import { useAnimatedStyle } from '@repo/kit/animated-hooks';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import { useContentWide } from '#lib/product/content-layout';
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
import { bandLookOf, type BandLook, type EdgeCall } from './band-state';
import { useBandFrame } from './use-band-frame';

export interface ConversationBandProps {
  call: EdgeCall;
  // How long the call has run, as the timer reads it.
  elapsed: string;
  // The call's bands of speech, read each frame: a page's function, or the shared value a phone's levels land in. With none the bars rest.
  spectrum?: SpectrumSource;
}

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
  state: BandLook['state'];
  spectrum?: SpectrumSource;
}

const measured = (event: LayoutChangeEvent): number =>
  event.nativeEvent.layout.width;

interface BarsProps extends StripProps {
  width: number;
  scale?: number;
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

function Bars({
  width,
  state,
  spectrum,
  scale = 1,
}: BarsProps): React.JSX.Element {
  const layout = barLayoutOf(width);

  return (
    <>{barsOf(layout, useBandFrame(state, layout.count, spectrum), scale)}</>
  );
}

// The bar count follows the room left beside the timer and any visible label.
function BarStrip({
  label,
  ...props
}: StripProps & { label?: string }): React.JSX.Element {
  const [width, setWidth] = useState(0);

  return (
    <View
      testID="conversation-band-strip"
      aria-hidden={label === undefined}
      accessible={label !== undefined}
      accessibilityRole={label === undefined ? undefined : 'image'}
      accessibilityLabel={label}
      className="min-w-0 flex-1"
      style={{ height: stripHeight }}
      onLayout={(event) => setWidth(measured(event))}
    >
      <Bars width={width} {...props} />
    </View>
  );
}

// The timer waits until the call connects; its digits are tabular, so it does not shift the label as it counts.
function Timer({ elapsed }: { elapsed: string }): React.JSX.Element {
  return (
    <View className="tabular-nums">
      <Text role="secondary" tone="muted">
        {elapsed}
      </Text>
    </View>
  );
}

// The label hugs its words, so the bars take every point it leaves.
interface LabelProps {
  look: BandLook;
  elapsed: string;
  showStateLabel: boolean;
}

function BandLabel({
  look,
  elapsed,
  showStateLabel,
}: LabelProps): React.JSX.Element {
  return (
    <View
      testID="conversation-band-label"
      className="ml-4 shrink-0 flex-row items-baseline gap-1.25"
    >
      {showStateLabel && (
        <Text role="badge" tone={look.tone}>
          {look.label}
        </Text>
      )}
      {look.timer && <Timer elapsed={elapsed} />}
    </View>
  );
}

const rowClass = 'h-11 w-full flex-row items-center px-4 pt-2.5';

export function ConversationBand(
  props: ConversationBandProps,
): React.JSX.Element {
  const look = bandLookOf(props.call);
  const wide = useContentWide();

  return (
    <View testID="conversation-band" className={rowClass}>
      <BarStrip
        state={look.state}
        spectrum={props.spectrum}
        label={wide ? undefined : look.label}
      />
      {(wide || look.timer) && (
        <BandLabel look={look} elapsed={props.elapsed} showStateLabel={wide} />
      )}
    </View>
  );
}

const miniScale = 0.5;

const miniBarCount = 5;

const miniWidth = (miniBarCount - 1) * barPitch + barWidth;

export type MiniConversationBandProps = Pick<
  ConversationBandProps,
  'call' | 'spectrum'
>;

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
        state={bandLookOf(call).state}
        spectrum={spectrum}
      />
    </View>
  );
}
