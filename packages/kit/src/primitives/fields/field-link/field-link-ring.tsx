import type { ReactElement } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useNativeTheme } from '#kit/native-theme';
import type { FieldLinkRing as Ring } from './field-link-props';
import { ringColor, ringShare } from './field-link-ring-share';

const box = 20;

const stroke = 2.5;

const radius = (box - stroke) / 2;

const circumference = 2 * Math.PI * radius;

// The track is the ring's ink at a tenth, as the Usage Meter's track is, so it shows on a card and in dark mode alike.
const trackOpacity = 0.12;

/*
 * The web's ring: a track and an arc from the top, clockwise. The row's label already reads the value, so the ring is
 * hidden from assistive technology.
 */
export function FieldLinkRing({ ring }: { ring: Ring }): ReactElement {
  const color = ringColor(ring, useNativeTheme().colors);
  const filled = ringShare(ring) * circumference;

  return (
    <View className="ml-4" aria-hidden>
      <Svg width={box} height={box} viewBox={`0 0 ${box} ${box}`}>
        <Circle
          cx={box / 2}
          cy={box / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeOpacity={trackOpacity}
          strokeWidth={stroke}
        />
        <Circle
          cx={box / 2}
          cy={box / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference}`}
          transform={`rotate(-90 ${box / 2} ${box / 2})`}
        />
      </Svg>
    </View>
  );
}
