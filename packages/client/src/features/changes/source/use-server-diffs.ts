import type { SessionDiffOutput } from '@repo/contracts';
import {
  InfiniteQueryObserver,
  type InfiniteData,
  notifyManager,
  replaceEqualDeep,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { type ClientError, useTRPC } from '#features/connection';
import { toFileDiffs } from '#features/feed';
import type {
  ChangesDiffReads,
  FileDiffPages,
} from '../view/changes-view-props';
import { type ChangesQuery, diffLinesPerPage } from './changes-source';

type Connection = {
  trpc: ReturnType<typeof useTRPC>;
  client: ReturnType<typeof useQueryClient>;
};

type DiffObserver = Pick<
  InfiniteQueryObserver<SessionDiffOutput, ClientError, FileDiffPages['pages']>,
  'subscribe' | 'updateResult' | 'getCurrentResult' | 'fetchNextPage'
>;

type DiffStore = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ChangesDiffReads['diffs'];
  // Makes a reader for each open path without one; called while drawing, as TanStack's own hooks make their observer.
  read: (paths: readonly string[]) => void;
  // Listens to the open paths' reads, and lets go of the folded ones.
  watch: (paths: readonly string[]) => void;
  // Stops listening, keeping each reader for a later `watch`.
  close: () => void;
  onLoadDiff: ChangesDiffReads['onLoadDiff'];
};

function toHunks(output: SessionDiffOutput): FileDiffPages['pages'][number] {
  const { operation, path, oldPath } = output.file;

  const [file] = toFileDiffs({
    type: 'diff',
    changes: [{ operation, path, oldPath }],
    patch: output.patch,
  });

  return file?.hunks ?? [];
}

const selectPages = (
  data: InfiniteData<SessionDiffOutput>,
): FileDiffPages['pages'] => data.pages.map(toHunks);

function observeDiff(
  { client, trpc }: Connection,
  { sessionId, comparison, open }: ChangesQuery,
  path: string,
): DiffObserver {
  const options = trpc.session.diff.infiniteQueryOptions(
    { sessionId, comparison, path, limit: diffLinesPerPage },
    {
      enabled: open,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      // A fold can replace the observer set. Only reload previously read files if Changes invalidated them.
      refetchOnMount: (query) => query.state.isInvalidated,
      notifyOnChangeProps: [
        'data',
        'isPending',
        'isFetching',
        'isFetchingNextPage',
        'hasNextPage',
        'error',
      ],
    },
  );

  return new InfiniteQueryObserver(client, { ...options, select: selectPages });
}

const noPages: FileDiffPages['pages'] = [];

/*
 * Loading is a first page or a next one on its way. A Checkout change reads every loaded page again behind the ones
 * drawn; showing that as loading flashed the list's spinner, and the file's next-page and status rows, after each Tool call.
 */
function diffOf(reader: DiffObserver): FileDiffPages {
  const read = reader.getCurrentResult();

  return {
    pages: read.data ?? noPages,
    loading: read.isPending || read.isFetchingNextPage,
    more: read.hasNextPage,
    loadError: read.error?.message,
  };
}

type Readers = Pick<DiffStore, 'read' | 'watch' | 'close'> & {
  readers: ReadonlyMap<string, DiffObserver>;
};

/*
 * useQueries creates ordinary observers. Each open file needs an infinite observer with its own next-page action.
 * An open file keeps its observer while it stays open, as TanStack's QueriesObserver keeps one per query, so a fold
 * or an open touches that one file's observer: building them all again ran every file's `select`, which parses its
 * patch.
 */
function openReaders(
  connection: Connection,
  query: ChangesQuery,
  // Told which file's read changed, or nothing when the open files did.
  changed: (path?: string) => void,
): Readers {
  const readers = new Map<string, DiffObserver>();
  const watched = new Map<string, () => void>();

  const read = (paths: readonly string[]): void => {
    for (const path of paths)
      if (!readers.has(path))
        readers.set(path, observeDiff(connection, query, path));
  };

  const stopWatching = (path: string): void => {
    watched.get(path)?.();
    watched.delete(path);
  };

  const startWatching = (path: string): void => {
    const reader = readers.get(path);

    if (!reader || watched.has(path)) return;

    watched.set(
      path,
      reader.subscribe(() => changed(path)),
    );
    reader.updateResult();
  };

  return {
    readers,
    read,
    watch(paths) {
      const open = new Set(paths);

      read(paths);

      for (const path of readers.keys()) {
        if (open.has(path)) continue;

        stopWatching(path);
        readers.delete(path);
      }

      for (const path of paths) startWatching(path);
      changed();
    },
    close() {
      for (const path of watched.keys()) stopWatching(path);
    },
  };
}

/*
 * A page asked for while its file's loaded pages are being read again waits, and is asked for once that read ends. A
 * page asked for when the reader is not due one is dropped, as the list asks again when it draws.
 */
interface PageAsker {
  askFor: ChangesDiffReads['onLoadDiff'];
  changed: (path?: string) => void;
}

function pageAsker(
  query: ChangesQuery,
  readers: () => ReadonlyMap<string, DiffObserver>,
): PageAsker {
  const wanted = new Map<string, number>();

  const askFor = (path: string, pages: number): void => {
    const reader = readers().get(path);
    const current = reader?.getCurrentResult();

    if (
      !query.open ||
      !reader ||
      !current?.hasNextPage ||
      current.error ||
      current.data?.length !== pages - 1
    )
      wanted.delete(path);
    else if (current.isFetching) wanted.set(path, pages);
    else {
      // Kept until the page lands, so a diff refresh that supersedes this read asks for it again once it ends.
      wanted.set(path, pages);
      void reader.fetchNextPage({ cancelRefetch: false });
    }
  };

  const changed = (path?: string): void => {
    const pages = path === undefined ? undefined : wanted.get(path);

    if (path !== undefined && pages !== undefined) askFor(path, pages);
  };

  return { askFor, changed };
}

function watchDiffs(connection: Connection, query: ChangesQuery): DiffStore {
  const listeners = new Set<() => void>();

  const notify = notifyManager.batchCalls((): void => {
    for (const listener of listeners) listener();
  });

  const asker = pageAsker(query, () => readers);

  const { readers, ...reading } = openReaders(connection, query, (path) => {
    asker.changed(path);
    notify();
  });

  let entries: ReadonlyArray<readonly [string, FileDiffPages]> = [];
  let snapshot: ChangesDiffReads['diffs'] = {};

  return {
    ...reading,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);

      return (): void => void listeners.delete(listener);
    },
    getSnapshot(): ChangesDiffReads['diffs'] {
      const next = Array.from(
        readers,
        ([path, reader]) => [path, diffOf(reader)] as const,
      );

      const shared = replaceEqualDeep(entries, next);

      if (shared !== entries) {
        entries = shared;
        snapshot = Object.fromEntries(entries);
      }

      return snapshot;
    },
    onLoadDiff: asker.askFor,
  };
}

export function useServerDiffs(
  { sessionId, comparison, open }: ChangesQuery,
  paths: readonly string[],
): ChangesDiffReads {
  const client = useQueryClient();
  const trpc = useTRPC();

  const branch =
    typeof comparison === 'object' ? comparison.branch : comparison;

  const kind = typeof comparison === 'object' ? 'branch' : comparison;

  const store = useMemo(
    () =>
      watchDiffs(
        { client, trpc },
        { sessionId, comparison: kind === 'branch' ? { branch } : kind, open },
      ),
    [client, trpc, sessionId, kind, branch, open],
  );

  store.read(paths);

  useEffect(() => store.close, [store]);
  useEffect(() => store.watch(paths), [store, paths]);

  const diffs = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  return { diffs, onLoadDiff: store.onLoadDiff };
}
