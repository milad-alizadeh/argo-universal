import type { AppRouter } from '@repo/engine/router';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TRPC } from '#features/connection';
import { memoryStorage } from '../mocks/memory-storage';
import { serverQueryPersister } from './features/servers/server-cache-store';
import { keepServer } from './server-cache';

const serverId = 'mac-mini';

// The Server answers after the App has had its turns; a dropped ask ends at once, as a closed Connection's does.
const serverAnswersMs = 50;

const settleMs = 150;

const sleep = (ms: number): Promise<void> =>
  new Promise<void>((resolve): void => {
    setTimeout(resolve, ms);
  });

// Now, pinned, and when the earlier visit kept the list: an hour before, stale yet young enough to restore.
const now = Date.UTC(2026, 11, 4, 12);

const keptAt = now - 3_600_000;

const keptList = { sessions: [{ sessionId: 'kept' }], nextCursor: null };

const answeredList = {
  sessions: [{ sessionId: 'answered' }],
  nextCursor: null,
};

// The Mac mini's keys, as its client names them (ADR-0073).
const proxyOf = (queryClient: QueryClient): TRPC =>
  createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient,
    keyPrefix: serverId,
  });

const listKeyOf = (queryClient: QueryClient): readonly unknown[] =>
  proxyOf(queryClient).session.list.queryOptions({ archived: false }).queryKey;

const serverAnswer = ({
  signal,
}: {
  signal: AbortSignal;
}): Promise<typeof answeredList> =>
  new Promise((resolve, reject): void => {
    signal.addEventListener('abort', (): void => reject(signal.reason));
    setTimeout((): void => resolve(answeredList), serverAnswersMs);
  });

// An earlier visit to the Mac mini left its Sessions list on the Device, an hour old.
async function keepListOnDevice(): Promise<void> {
  const earlier = new QueryClient();
  const queryKey = listKeyOf(earlier);

  earlier.setQueryData(queryKey, keptList, { updatedAt: keptAt });
  await serverQueryPersister(serverId).persistQueryByKey(queryKey, earlier);
}

let uncaught: Error[] = [];

const remember = (reason: Error): void => {
  uncaught.push(reason);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  vi.stubGlobal('window', { localStorage: memoryStorage() });
  uncaught = [];
  process.on('unhandledRejection', remember);
});

afterEach(() => {
  process.off('unhandledRejection', remember);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/*
 * Moving to the Mac mini opens its list, which restores from the Device and is asked again as
 * stale. Another read of the list starts before that ask, as a second view mounting does, and then the Connection
 * drops and comes back, and the list catches up by replacing the read in flight. No cancelled read is left rejected
 * with no one to handle it.
 */
it('leaves no CancelledError uncaught after a Server switch and a Connection drop', async () => {
  await keepListOnDevice();

  const switched = new QueryClient();
  const device = keepServer(switched, serverId);
  const queryKey = listKeyOf(switched);
  const list = { queryKey };

  new QueryObserver(switched, { queryKey, queryFn: serverAnswer }).subscribe(
    (): void => {},
  );

  await switched.getQueryCache().find(list)?.promise;
  void switched.refetchQueries(list);
  await sleep(10);

  // Back from the drop, the list replaces the read in flight, as its catch-up does.
  await switched.refetchQueries(list, { cancelRefetch: true });
  await sleep(settleMs);

  device.stop();
  expect(uncaught).toStrictEqual([]);
  expect(switched.getQueryData(queryKey)).toStrictEqual(answeredList);
});

// The list the Device kept an hour ago shows at once and is then asked again of the Server, with nothing else asking.
it('asks the Server again for a list restored stale from the Device', async () => {
  await keepListOnDevice();

  const switched = new QueryClient();
  const device = keepServer(switched, serverId);
  const queryKey = listKeyOf(switched);

  new QueryObserver(switched, { queryKey, queryFn: serverAnswer }).subscribe(
    (): void => {},
  );

  await switched.getQueryCache().find({ queryKey })?.promise;
  expect(switched.getQueryData(queryKey)).toStrictEqual(keptList);

  await vi.waitFor((): void => {
    expect(switched.getQueryData(queryKey)).toStrictEqual(answeredList);
  });
  device.stop();
  expect(uncaught).toStrictEqual([]);
});
