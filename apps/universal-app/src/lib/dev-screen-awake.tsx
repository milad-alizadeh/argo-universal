import {
  addBatteryStateListener,
  BatteryState,
  getBatteryStateAsync,
} from 'expo-battery';
import { useKeepAwake } from 'expo-keep-awake';
import { type JSX, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import {
  type ChargingMonitor,
  watchChargingInForeground,
} from './charging-in-foreground';

function isPluggedIn(state: BatteryState): boolean {
  return (
    state === BatteryState.CHARGING ||
    state === BatteryState.FULL ||
    state === BatteryState.NOT_CHARGING
  );
}

const monitor: ChargingMonitor = {
  isForeground: () => AppState.currentState === 'active',
  onForegroundChange: (listener) => {
    const subscription = AppState.addEventListener('change', (state) => {
      listener(state === 'active');
    });

    return (): void => subscription.remove();
  },
  readPluggedIn: async () => isPluggedIn(await getBatteryStateAsync()),
  onPluggedInChange: (listener) => {
    const subscription = addBatteryStateListener(({ batteryState }) => {
      listener(isPluggedIn(batteryState));
    });

    return (): void => subscription.remove();
  },
};

export function DevScreenAwake(): JSX.Element | null {
  const [shouldKeepAwake, setShouldKeepAwake] = useState(false);
  useEffect(() => watchChargingInForeground(monitor, setShouldKeepAwake), []);

  return shouldKeepAwake ? <ScreenWakeLock /> : null;
}

function ScreenWakeLock(): null {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  return null;
}
