import type { QueryClient } from '@tanstack/react-query';
// Leaf imports for the values: a node test cannot import a feature's index (React Native, "Flow is not supported").
import {
  forgetServerMedia,
  rememberServerMedia,
} from './features/connection/api/channel/media-store';
import type { ServersStoreHooks } from './features/servers';
import {
  forgetServerCache,
  rememberServerCache,
} from './features/servers/server-cache-store';
import { serverKey } from './lib/product/server-key';

// Wipe a forgotten Server's answers from memory and the Device.
export function serversStoreHooks(queryClient: QueryClient): ServersStoreHooks {
  return {
    onForgotten: [
      forgetServerMedia,
      forgetServerCache,
      (serverId) =>
        queryClient.removeQueries({ queryKey: serverKey(serverId) }),
    ],
    onAdded: [rememberServerMedia, rememberServerCache],
  };
}
