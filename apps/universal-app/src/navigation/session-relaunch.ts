import AsyncStorage from '@react-native-async-storage/async-storage';
import { sessionRelaunchPath } from '@repo/client/session-relaunch';

const storageKey = 'last-session-route';

type Storage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>;

interface SessionRelaunch {
  remember(href: string): Promise<void>;
  launch(
    path: string,
    initial: boolean,
    root: () => string,
  ): Promise<string> | undefined;
}

function restorablePath(href: string): string | undefined {
  const [path = '', query] = href.split('?');

  return sessionRelaunchPath(path, new URLSearchParams(query).get('server'));
}

export function createSessionRelaunch(storage: Storage): SessionRelaunch {
  async function remember(href: string): Promise<void> {
    const saved = restorablePath(href);

    return saved
      ? storage.setItem(storageKey, saved)
      : storage.removeItem(storageKey);
  }

  async function openSaved(path: string): Promise<string> {
    const kept = await storage.getItem(storageKey).catch(() => null);

    return (kept && restorablePath(kept)) || path;
  }

  return {
    remember,
    launch(path, initial, root): Promise<string> | undefined {
      return initial && (path === '/' || path === root())
        ? openSaved(path)
        : undefined;
    },
  };
}

export const sessionRelaunch = createSessionRelaunch(AsyncStorage);
