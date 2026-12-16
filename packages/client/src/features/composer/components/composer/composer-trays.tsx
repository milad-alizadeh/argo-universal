import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { ComposerStatusControls } from '../composer-status/composer-status';
import { TrayCheckout } from './composer-tray-checkout';
import {
  composerBottomTrayTuckClass,
  composerTrayClass,
  composerTrayRowClass,
} from './composer-tray-class';
import type {
  BottomTrayLayout,
  WideStatusLayout,
  StatusLayout,
  CheckoutLayout,
} from './composer-tray-types';

export {
  ComposerChangesBeside,
  ComposerChangesRow,
  ComposerPlans,
  hasTrayChanges,
  hasTrayPlan,
} from './composer-top-tray';

export function ComposerBottomTray(
  layout: BottomTrayLayout,
): React.JSX.Element | null {
  if (!layout.wide) return null;

  return <ComposerWideStatus {...layout} />;
}

const statusTrayClass = cn(
  composerTrayClass,
  composerBottomTrayTuckClass,
  'rounded-b-2xl',
);

function ComposerWideStatus(
  layout: WideStatusLayout,
): React.JSX.Element | null {
  if (!(layout.props.configuration || layout.props.status)) return null;

  return (
    <View testID="composer-status-tray" className={statusTrayClass}>
      <View className={composerTrayRowClass}>
        <ComposerTrayStatus {...layout} />
        {/* The Checkout's name gives up its width first, so the status controls keep theirs. */}
        <View className="flex-1" />
        <ComposerTrayCheckout {...layout} />
      </View>
    </View>
  );
}

function ComposerTrayStatus({
  props,
  inactive,
}: StatusLayout): React.JSX.Element | null {
  return props.status ? (
    <View className="shrink-0">
      <ComposerStatusControls status={props.status} disabled={inactive} />
    </View>
  ) : null;
}

function ComposerTrayCheckout({
  props,
  inactive,
}: CheckoutLayout): React.JSX.Element | null {
  return props.configuration ? (
    <View className="min-w-0 shrink">
      <TrayCheckout
        checkout={props.configuration.checkout}
        disabled={inactive}
      />
    </View>
  ) : null;
}
