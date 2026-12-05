import type { SessionDiffOutput } from '@repo/contracts';
import {
  InfiniteQueryObserver,
  type InfiniteData,
  notifyManager,
  replaceEqualDeep,
  useQueryClient,
} from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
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
        'hasNextPage',
        'error',
      ],
    },
  );

  return new InfiniteQueryObserver(client, { ...options, select: selectPages });
}

const noPages: FileDiffPages['pages'] = [];

function diffOf(reader: DiffObserver): FileDiffPages {
  const read = reader.getCurrentResult();

  return {
    pages: read.data ?? noPages,
    loading: read.isPending || read.isFetching,
    more: read.hasNextPage,
    loadError: read.error?.message,
  };
}

// useQueries creates ordinary observers. Each open file needs an infinite observer with its own next-page action.
function watchDiffs(
  connection: Connection,
  query: ChangesQuery,
  paths: readonly string[],
): DiffStore {
  const readers = new Map(
    paths.map((path) => [path, observeDiff(connection, query, path)]),
  );

  let entries: ReadonlyArray<readonly [string, FileDiffPages]> = [];
  let snapshot: ChangesDiffReads['diffs'] = {};

  return {
    subscribe(listener: () => void): () => void {
      const notify = notifyManager.batchCalls(listener);

      const unsubscribe = Array.from(readers.values(), (reader) => {
        const stop = reader.subscribe(notify);
        reader.updateResult();

        return stop;
      });

      return (): void => {
        for (const stop of unsubscribe) stop();
      };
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
    onLoadDiff(path: string, pages: number): void {
      const reader = readers.get(path);
      const read = reader?.getCurrentResult();

      if (
        query.open &&
        read?.hasNextPage &&
        read.data?.length === pages - 1 &&
        !read.isFetching
      )
        void reader?.fetchNextPage({ cancelRefetch: false });
    },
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
        paths,
      ),
    [client, trpc, sessionId, kind, branch, open, paths],
  );

  const diffs = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  return { diffs, onLoadDiff: store.onLoadDiff };
}
