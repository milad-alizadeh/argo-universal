import type { Connection } from './connection';

/*
 * Tells each Connection whether the App is in the foreground. A phone's WebSocket closes while the App is suspended,
 * and the Connection takes that loss as no loss to show; a desktop window out of focus keeps its WebSocket, so only
 * phones say they went to the background.
 */
export function signalAppForeground(
  connections: Iterable<Connection>,
  active: boolean,
  // React Native's `Platform.OS`.
  platform: string,
): void {
  for (const connection of connections) {
    if (active) connection.foreground();
    else if (platform !== 'web') connection.background();
  }
}
