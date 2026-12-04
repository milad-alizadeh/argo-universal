import AsyncStorage from '@react-native-async-storage/async-storage';
import { expect, it, vi } from 'vitest';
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
import { createServerQueryClient } from './server-cache';
import { serversStoreHooks } from './servers-store-hooks';

const studio = { name: 'Studio', key: 'studio-key' };

it('wipes what the App kept of a Server through the hooks the App uses', async () => {
  vi.stubGlobal('window', { localStorage: memoryStorage() });
  const store = createServersStore(undefined, serversStoreHooks);
  const kept = `query-cache:${studio.key}:-feed`;

  store.add(studio);
  await AsyncStorage.setItem(kept, '{}');
  store.remove(studio.key);

  await vi.waitFor(async () =>
    expect(await AsyncStorage.getItem(kept)).toBeNull(),
  );
});

it('wipes both the images and the query cache, and lifts both when a Server is added again', () => {
  expect(serversStoreHooks).toEqual({
    onForgotten: [forgetServerMedia, forgetServerCache],
    onAdded: [rememberServerMedia, rememberServerCache],
  });
});

it('opens the new Server cache when its re-pairing is published', async () => {
  vi.stubGlobal('window', { localStorage: memoryStorage() });
  const store = createServersStore(undefined, serversStoreHooks);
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
        { client: createServerQueryClient(studio.key), serverId: studio.key },
        address,
        fresh,
      );
  });

  store.add(studio);
  stop();

  await vi.waitFor(async () =>
    expect(
      await createServerQueryClient(studio.key).fetchQuery(
        loadingTreeQuery(studio.key, address),
      ),
    ).toEqual(fresh),
  );
});
