import AsyncStorage from '@react-native-async-storage/async-storage';
import { sessionRelaunchPath } from '@repo/contracts/session-route';

const storageKey = 'last-session-route';

function restorablePath(href: string): string | undefined {
  const [path = '', query] = href.split('?');
  return sessionRelaunchPath(path, new URLSearchParams(query).get('server'));
}

export async function rememberSessionRoute(href: string): Promise<void> {
  const saved = restorablePath(href);

  if (saved) await AsyncStorage.setItem(storageKey, saved);
  else await AsyncStorage.removeItem(storageKey);
}

export async function readSessionRoute(): Promise<string | undefined> {
  const kept = await AsyncStorage.getItem(storageKey).catch(() => null);

  return kept ? restorablePath(kept) : undefined;
}
