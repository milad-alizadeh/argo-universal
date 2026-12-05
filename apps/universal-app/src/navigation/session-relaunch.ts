import AsyncStorage from '@react-native-async-storage/async-storage';

const storageKey = 'last-session-route';

// Keep the Server-bearing URL that Expo Router produced from sessionHref(id, serverId).
function sessionPath(href: string): string | undefined {
  const [path = '', search] = href.split('?');
  if (!/^\/sessions\/[^/#]+$/.test(path) || path === '/sessions/new')
    return undefined;

  const server = new URLSearchParams(search).get('server');

  return server ? `${path}?${new URLSearchParams({ server })}` : undefined;
}

export async function rememberSessionRoute(href: string): Promise<void> {
  const path = sessionPath(href);

  if (path) await AsyncStorage.setItem(storageKey, path);
  else await AsyncStorage.removeItem(storageKey);
}

export async function readSessionRoute(): Promise<string | undefined> {
  const kept = await AsyncStorage.getItem(storageKey).catch(() => null);

  return kept ? sessionPath(kept) : undefined;
}
