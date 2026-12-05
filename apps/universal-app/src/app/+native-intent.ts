import { createURL } from 'expo-linking';
import { Platform } from 'react-native';
import { pairLinkEnabled, pairPathOf } from '@/lib/pair-link';
import { sessionRelaunch } from '../navigation/session-relaunch';

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | Promise<string> {
  const restored =
    Platform.OS === 'ios'
      ? sessionRelaunch.launch(path, initial, () => createURL('/'))
      : undefined;

  return restored ?? pairPathOf(path, pairLinkEnabled);
}
