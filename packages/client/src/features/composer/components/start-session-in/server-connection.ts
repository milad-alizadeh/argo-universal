import type { AppServerState } from '#features/servers';
import { useServerPaired } from '#lib/product/server-scope';

// New Session knows only whether its Server answers; one retrying reads as connecting, as its Sessions tab does.
export const startServerState = (connected: boolean): AppServerState =>
  connected ? 'connected' : 'connecting';

// A Server named for a paired computer shows its dot, and any Server shows it while it retries.
export function useShowsConnection(connected: boolean): boolean {
  return useServerPaired() || !connected;
}
