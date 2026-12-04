import { useCallback } from 'react';
import { Platform } from 'react-native';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { useScreenFocusEffect } from '#lib/product/navigation/navigation';

const pauseWhenCovered = Platform.OS === 'ios' && !Platform.isPad;

// The native stack can freeze the list. Focus still reaches its UI-thread animations through the shared value.
export function useSessionsLogoMotion(): SharedValue<boolean> | undefined {
  const visible = useSharedValue(false);
  useScreenFocusEffect(
    useCallback(() => {
      if (!pauseWhenCovered) return;

      visible.set(true);

      return (): void => visible.set(false);
    }, [visible]),
  );

  return pauseWhenCovered ? visible : undefined;
}
