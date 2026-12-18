import { cn } from '@repo/kit/utils';
import type { JSX } from 'react';
import { View } from 'react-native';
import {
  fullPercent,
  type ContextMeterZone,
  type ContextZone,
} from '../../utils/status';

export const successBackgroundClassName = 'bg-success';

export const warningBackgroundClassName = 'bg-warning';

interface MeterProps {
  percent: number;
  // A Context meter tints its fill by zone and marks where the smart zone ends, when that falls inside the window.
  zone?: ContextMeterZone;
  // A Usage limit close to its end fills in red.
  nearEnd?: boolean;
  className?: string;
}

export const zoneBackgroundClassName = (zone: ContextZone): string =>
  zone === 'smart' ? successBackgroundClassName : warningBackgroundClassName;

function MeterFill({ percent, zone, nearEnd }: MeterProps): JSX.Element {
  return (
    <View
      className={cn(
        'h-full rounded-full bg-foreground',
        zone && zoneBackgroundClassName(zone.current),
        nearEnd && 'bg-danger',
      )}
      style={{ width: `${Math.max(0, Math.min(fullPercent, percent))}%` }}
    />
  );
}

// The track and the smart-zone tick tint the foreground, so they show on a card, on the page surface and in dark mode alike.
const trackClassName = 'h-1.5 rounded-full bg-foreground/10 overflow-hidden';

export function Meter(props: MeterProps): JSX.Element {
  const { percent, zone, nearEnd, className } = props;

  return (
    <View
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={fullPercent}
      aria-valuenow={percent}
      className={cn(trackClassName, className)}
    >
      <MeterFill percent={percent} zone={zone} nearEnd={nearEnd} />
      {zone?.boundaryPercent !== undefined && (
        <SmartZoneBoundary percent={zone.boundaryPercent} />
      )}
    </View>
  );
}

function SmartZoneBoundary({ percent }: { percent: number }): JSX.Element {
  return (
    <View
      className="absolute top-0 bottom-0 w-0.5 bg-foreground/30"
      style={{ left: `${percent}%` }}
    />
  );
}
