import { createURL } from 'expo-linking';
import { Platform } from 'react-native';
import { pairLinkEnabled, pairPathOf } from '@/lib/pair-link';
import { readSessionRoute } from '../navigation/session-relaunch';

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | Promise<string> {
  if (
    Platform.OS === 'ios' &&
    initial &&
    (path === '/' || path === createURL('/'))
  )
    return readSessionRoute().then((saved) => saved ?? path);

  return pairPathOf(path, pairLinkEnabled);
}
