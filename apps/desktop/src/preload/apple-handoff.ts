import type {
  AppleHandoffPlace,
  AppleHandoffUserInfo,
  DesktopBridge,
} from '@repo/contracts';
import type { IpcRendererEvent } from 'electron';

type Bridge = NonNullable<DesktopBridge['appleHandoff']>;

type Listener = Parameters<Bridge['onContinue']>[0];

// The part of Electron's `ipcRenderer` this uses.
export interface AppleHandoffRenderer {
  on(
    channel: string,
    listener: (event: IpcRendererEvent, userInfo: AppleHandoffUserInfo) => void,
  ): void;
  send(channel: string, place?: AppleHandoffPlace | null): void;
}

/*
 * The page's end of Apple Handoff. Main sends each continued activity here, and the first listener tells main the
 * page can take the ones it holds. One that arrives while nothing listens waits for the next listener.
 */
export function appleHandoffBridge(renderer: AppleHandoffRenderer): Bridge {
  const listeners = new Set<Listener>();
  const held: AppleHandoffUserInfo[] = [];

  renderer.on(
    'apple-handoff:continue',
    (_event, userInfo: AppleHandoffUserInfo): void => {
      if (listeners.size === 0) held.push(userInfo);

      for (const listener of listeners) listener(userInfo);
    },
  );

  return {
    offer: (place) => renderer.send('apple-handoff:offer', place),
    onContinue: (listener) => {
      listeners.add(listener);

      for (const userInfo of held.splice(0)) listener(userInfo);

      renderer.send('apple-handoff:ready');

      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}
