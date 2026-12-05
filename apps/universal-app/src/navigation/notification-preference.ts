import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const preferenceKey = 'device-system-notifications';

export function useNotificationPreference(): readonly [
  boolean | undefined,
  (enabled: boolean) => void,
] {
  const [enabled, setEnabled] = useState<boolean>();

  useEffect(() => {
    let current = true;
    void AsyncStorage.getItem(preferenceKey).then(
      (stored) => {
        if (current) setEnabled(stored === 'true');
      },
      () => {
        if (current) setEnabled(false);
      },
    );

    return (): void => {
      current = false;
    };
  }, []);

  const choose = useCallback((next: boolean): void => {
    setEnabled(next);
    void AsyncStorage.setItem(preferenceKey, String(next)).catch(() => {});
  }, []);

  return [enabled, choose];
}
