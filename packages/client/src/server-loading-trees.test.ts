import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WireNode } from '@repo/contracts/plugins/wire';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createDeviceQueryClient,
  restoreMockServer,
} from '../mocks/device-query-client';
import { memoryStorage } from '../mocks/memory-storage';
import {
  keep,
  type LoadingPage,
  loadingTreeQuery,
} from './features/plugins/stores/loading-trees';
import {
  forgetServerCache,
  rememberServerCache,
  serverCacheStorage,
} from './features/servers/server-cache-store';
import { keptForMs } from './kept-for';
import { trimDevice } from './server-cache';

const serverId = 'server-1';

const text = (body: string): WireNode => ({
  type: 'Text',
  key: 'body',
  props: { text: body },
  slots: {},
  children: [],
});

const page = (projectId: string, path = '/issues'): LoadingPage => ({
  pluginId: 'jira',
  path,
  projectId,
});

const restart = (id: string, address: LoadingPage): Promise<WireNode | null> =>
  createDeviceQueryClient(id).fetchQuery(loadingTreeQuery(id, address));

const pluginKeys = async (): Promise<readonly string[]> =>
  (await AsyncStorage.getAllKeys()).filter((key) =>
    key.includes('plugin-loading-tree'),
  );

beforeEach(() => {
  vi.stubGlobal('window', { localStorage: memoryStorage() });
  rememberServerCache(serverId);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps one Project's rows apart from another's", async () => {
  const client = createDeviceQueryClient(serverId);

  keep({ client: client, serverId }, page('alpha'), text('Alpha issues'));
  keep({ client: client, serverId }, page('beta'), text('Beta issues'));

  await vi.waitFor(async () => {
    expect(await restart(serverId, page('alpha'))).toEqual(
      text('Alpha issues'),
    );
    expect(await restart(serverId, page('beta'))).toEqual(text('Beta issues'));
  });
});

it('writes again only when the first rows change', async () => {
  const client = createDeviceQueryClient(serverId);
  const write = vi.spyOn(AsyncStorage, 'setItem');
  const board = page('alpha', '/board');

  keep({ client: client, serverId }, board, text('Board'));
  keep({ client: client, serverId }, board, text('Board'));
  keep({ client: client, serverId }, board, text('Board, moved'));

  await vi.waitFor(async () => {
    expect(await restart(serverId, board)).toEqual(text('Board, moved'));
    expect(write).toHaveBeenCalledTimes(2);
  });
});

it('keeps nothing of a page too large to keep', async () => {
  const client = createDeviceQueryClient(serverId);
  const large = page('alpha', '/large');

  keep({ client: client, serverId }, large, text('x'.repeat(70_000)));

  expect(await client.fetchQuery(loadingTreeQuery(serverId, large))).toBeNull();
  expect(await pluginKeys()).toEqual([]);
});

it('restores only the scrubbed Skeleton projection from the per-Server cache after a restart', async () => {
  const root = text('Restored issues');
  const address = page('restart');

  keep({ client: createDeviceQueryClient(serverId), serverId }, address, {
    ...root,
    props: { ...root.props, onPress: { operation: 'open an issue' } },
  });

  await vi.waitFor(async () => {
    expect(await pluginKeys()).toEqual([
      expect.stringMatching(/^query-cache:server-1:/),
    ]);
    expect(await restart(serverId, address)).toEqual(root);
  });
});

it('expires saved Skeletons and removes legacy keys that have no timestamp', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(keptForMs);

  const address = page('alpha');
  const legacy = 'retired-server:plugin-loading-tree:jira:alpha:/issues';
  const independent = 'query-cache:server-2:-unrelated';
  await AsyncStorage.setItem(legacy, JSON.stringify(text('Legacy issues')));
  await AsyncStorage.setItem(independent, '{}');
  keep(
    { client: createDeviceQueryClient(serverId), serverId },
    address,
    text('New issues'),
  );
  await vi.waitFor(async () =>
    expect(await restart(serverId, address)).toEqual(text('New issues')),
  );

  vi.setSystemTime(2 * keptForMs + 1);

  await trimDevice({ serverId });

  expect(await pluginKeys()).toEqual([]);
  expect(await restart(serverId, address)).toBeNull();
  expect(await AsyncStorage.getItem(independent)).toBe('{}');
});

it('retries the same Skeleton after storage refuses a write', async () => {
  const client = createDeviceQueryClient(serverId);
  const address = page('alpha');
  const root = text('Retry these issues');

  const write = vi
    .spyOn(AsyncStorage, 'setItem')
    .mockRejectedValueOnce(new Error('storage refused the write'));

  keep({ client: client, serverId }, address, root);
  await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
  expect(await restart(serverId, address)).toBeNull();

  keep({ client: client, serverId }, address, root);

  await vi.waitFor(async () =>
    expect(await restart(serverId, address)).toEqual(root),
  );
  expect(write).toHaveBeenCalledTimes(2);
});

it('wipes only the removed Server’s Skeletons including its write already in flight', async () => {
  const address = page('shared');
  const other = 'server-10';
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const write = AsyncStorage.setItem.bind(AsyncStorage);
  vi.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key, value) => {
    if (key.startsWith('query-cache:server-1:')) {
      started.resolve();
      await release.promise;
      await write(key, value);
      finished.resolve();

      return;
    }

    await write(key, value);
  });
  const oldClient = createDeviceQueryClient(serverId);

  keep({ client: oldClient, serverId }, address, text('Removed'));
  await started.promise;
  restoreMockServer(oldClient, other);
  keep({ client: oldClient, serverId: other }, address, text('Still paired'));

  const wiped = forgetServerCache(serverId);
  release.resolve();
  await Promise.all([finished.promise, wiped]);

  const keys = await pluginKeys();

  expect(keys).not.toContainEqual(
    expect.stringMatching(/^query-cache:server-1:/),
  );
  expect(await restart(serverId, address)).toBeNull();
  await vi.waitFor(async () =>
    expect(await restart(other, address)).toEqual(text('Still paired')),
  );
});

it('leaves only the new pairing’s Skeleton when writes overlap removal and re-pairing', async () => {
  const address = page('shared');
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const write = AsyncStorage.setItem.bind(AsyncStorage);
  vi.spyOn(AsyncStorage, 'setItem').mockImplementationOnce(
    async (key, value) => {
      started.resolve();
      await release.promise;
      await write(key, value);
      finished.resolve();
    },
  );
  const oldClient = createDeviceQueryClient(serverId);
  keep({ client: oldClient, serverId }, address, text('Old pending write'));
  await started.promise;
  const wiped = forgetServerCache(serverId);

  rememberServerCache(serverId);
  keep(
    { client: createDeviceQueryClient(serverId), serverId },
    address,
    text('New pairing'),
  );
  keep({ client: oldClient, serverId }, address, text('Late old pairing'));
  // Let the persister hand off both writes before using the Server's storage queue as a barrier.
  await Promise.resolve();

  const settled = serverCacheStorage(serverId).removeItem(
    'query-cache:server-1:-unused',
  );

  release.resolve();
  await Promise.all([finished.promise, wiped, settled]);

  expect(await restart(serverId, address)).toEqual(text('New pairing'));
});
