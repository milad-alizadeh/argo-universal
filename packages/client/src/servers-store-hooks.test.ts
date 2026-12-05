import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import {
  createDeviceQueryClient,
  restoreMockServer,
} from '../mocks/device-query-client';
import { memoryStorage } from '../mocks/memory-storage';
import {
  forgetServerMedia,
  rememberServerMedia,
} from './features/connection/api/channel/media-store';
import {
  keep,
  loadingTreeQuery,
} from './features/plugins/stores/loading-trees';
import {
  forgetServerCache,
  rememberServerCache,
} from './features/servers/server-cache-store';
import { createServersStore } from './features/servers/servers-store';
import { serverKey } from './lib/product/server-key';
import { serversStoreHooks } from './servers-store-hooks';

const studio = { name: 'Studio', key: 'studio-key' };

it('wipes what the App kept of a Server through the hooks the App uses', async () => {
  vi.stubGlobal('window', { localStorage: memoryStorage() });
  const queryClient = new QueryClient();
  const store = createServersStore(undefined, serversStoreHooks(queryClient));
  const kept = `query-cache:${studio.key}:-feed`;

  store.add(studio);
  await AsyncStorage.setItem(kept, '{}');
  const studioFeed = serverKey(studio.key, 'feed');
  const ownFeed = serverKey('server-device', 'feed');

  queryClient.setQueryData(studioFeed, 'Studio Feed');
  queryClient.setQueryData(ownFeed, 'Own Server Feed');
  store.remove(studio.key);

  expect(queryClient.getQueryData(studioFeed)).toBeUndefined();
  expect(queryClient.getQueryData(ownFeed)).toBe('Own Server Feed');

  await vi.waitFor(async () =>
    expect(await AsyncStorage.getItem(kept)).toBeNull(),
  );
});

it('wipes both the images and the query cache, and lifts both when a Server is added again', () => {
  expect(serversStoreHooks(new QueryClient())).toEqual({
    onForgotten: [forgetServerMedia, forgetServerCache, expect.any(Function)],
    onAdded: [rememberServerMedia, rememberServerCache],
  });
});

it('opens the new Server cache when its re-pairing is published', async () => {
  vi.stubGlobal('window', { localStorage: memoryStorage() });
  const queryClient = new QueryClient();
  const store = createServersStore(undefined, serversStoreHooks(queryClient));
  const address = { pluginId: 'jira', path: '/issues' };

  const fresh: Parameters<typeof keep>[2] = {
    type: 'Text',
    key: 'fresh',
    props: { text: 'New pairing' },
    slots: {},
    children: [],
  };

  store.add(studio);
  store.remove(studio.key);

  const stop = store.subscribe(() => {
    if (store.getSnapshot().lookingAt === studio.key)
      keep(
        {
          client: restoreMockServer(queryClient, studio.key),
          serverId: studio.key,
        },
        address,
        fresh,
      );
  });

  store.add(studio);
  stop();

  await vi.waitFor(async () =>
    expect(
      await createDeviceQueryClient(studio.key).fetchQuery(
        loadingTreeQuery(studio.key, address),
      ),
    ).toEqual(fresh),
  );
});
