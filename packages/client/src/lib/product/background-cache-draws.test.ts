import {
  notifyManager,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AppStateSource,
  pauseBackgroundCacheDrawsOn,
} from './background-cache-draws-gate';

type Listener = (state: string) => void;

interface FakeAppState extends AppStateSource {
  emit: (next: string) => void;
}

function createFakeAppState(): FakeAppState {
  let current = 'active';
  const listeners = new Set<Listener>();

  return {
    get currentState(): string {
      return current;
    },
    addEventListener: (_type, listener) => {
      listeners.add(listener);

      return {
        remove: (): void => {
          listeners.delete(listener);
        },
      };
    },
    emit: (next: string): void => {
      current = next;

      for (const listener of listeners) listener(next);
    },
  };
}

interface Harness {
  appState: FakeAppState;
  queryClient: QueryClient;
  key: readonly ['sessions'];
  received: (number | undefined)[];
  stop: () => void;
  cleanup: () => void;
}

function createHarness(): Harness {
  const appState = createFakeAppState();
  const stop = pauseBackgroundCacheDrawsOn(appState);
  const queryClient = new QueryClient();
  const key = ['sessions'] as const;
  queryClient.setQueryData(key, 0);

  const observer = new QueryObserver<number>(queryClient, { queryKey: key });
  const received: (number | undefined)[] = [];

  // React Query's useBaseQuery wraps store listeners with notifyManager.batchCalls.
  const unsubscribe = observer.subscribe(
    notifyManager.batchCalls((result) => {
      received.push(result.data);
    }),
  );

  vi.runAllTimers();
  received.length = 0;

  return {
    appState,
    queryClient,
    key,
    received,
    stop,
    cleanup: (): void => {
      unsubscribe();
      stop();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('pauseBackgroundCacheDrawsOn', () => {
  it('writes to the cache while backgrounded and flushes observers on return', () => {
    const { appState, queryClient, key, received, cleanup } = createHarness();

    appState.emit('background');

    queryClient.setQueryData(key, 1);
    queryClient.setQueryData(key, 2);
    queryClient.setQueryData(key, 3);
    vi.runAllTimers();

    // The cache holds the latest write immediately, without notifying observers while hidden.
    expect(queryClient.getQueryData(key)).toBe(3);
    expect(received).toEqual([]);

    appState.emit('inactive');
    vi.runAllTimers();

    expect(received.at(-1)).toBe(3);

    cleanup();
  });

  it('keeps notifying while the App is inactive (e.g. Control Center or permission prompt)', () => {
    const { appState, queryClient, key, received, cleanup } = createHarness();

    appState.emit('inactive');

    queryClient.setQueryData(key, 1);
    vi.runAllTimers();

    expect(received).toEqual([1]);

    cleanup();
  });

  it('restores normal scheduling and flushes pending updates on cleanup', () => {
    const { appState, queryClient, key, received, stop, cleanup } =
      createHarness();

    appState.emit('background');
    queryClient.setQueryData(key, 4);
    vi.runAllTimers();
    expect(received).toEqual([]);

    stop();
    vi.runAllTimers();
    expect(received.at(-1)).toBe(4);

    queryClient.setQueryData(key, 5);
    vi.runAllTimers();
    expect(received.at(-1)).toBe(5);

    cleanup();
  });
});
