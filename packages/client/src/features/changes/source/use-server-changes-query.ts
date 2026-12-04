import {
  type BlobRef,
  type SessionBranchesOutput,
  type SessionChangesOutput,
} from '@repo/contracts';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import {
  type ClientError,
  useBlobUrl,
  useConnectionState,
  useTRPC,
} from '#features/connection';
import { useBlobRefUri } from '#features/feed';
import type { FileImages, ImageSide } from '../view/changes-images';
import {
  type ChangesQuery,
  type ChangesScope,
  type ChangesSource,
  type FilesPages,
  type Loaded,
} from './changes-source';
import { ReloadPacer } from './reload-pacer';
import { useServerDiffs } from './use-server-diffs';

type Read<Data> = {
  data?: Data;
  isPending: boolean;
  error: Pick<ClientError, 'message'> | null;
};

const loaded = <Data>(read: Read<Data>): Loaded<Data> => ({
  data: read.data,
  pending: read.isPending,
  error: read.error?.message,
});

function useServerBranches(scope: ChangesScope): Loaded<SessionBranchesOutput> {
  const trpc = useTRPC();

  return loaded(
    useQuery(
      trpc.session.listBranches.queryOptions(
        { sessionId: scope.sessionId },
        { enabled: scope.open },
      ),
    ),
  );
}

type PagesRead = Read<{ pages: SessionChangesOutput[] }> & {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<object>;
};

// One next page at a time: asking again while it loads does nothing.
const pagesOf = (files: PagesRead): FilesPages => ({
  pages: files.data?.pages,
  error: files.error?.message,
  more: files.hasNextPage,
  loadMore: () => {
    if (!files.isFetchingNextPage) void files.fetchNextPage();
  },
});

// A page holds the Server's page of files; the list asks for the next as its end comes into view.
function useServerFiles(query: ChangesQuery): FilesPages {
  const trpc = useTRPC();

  return pagesOf(
    useInfiniteQuery(
      trpc.session.changes.infiniteQueryOptions(
        { sessionId: query.sessionId, comparison: query.comparison },
        {
          enabled: query.open,
          getNextPageParam: (page) => page.nextCursor ?? undefined,
        },
      ),
    ),
  );
}

type QueryClient = ReturnType<typeof useQueryClient>;

type TRPC = ReturnType<typeof useTRPC>;

// Marks a Session's files and every diff page read stale, and reloads those in use.
const changesReload =
  (queryClient: QueryClient, trpc: TRPC, sessionId: string) =>
  async (): Promise<void> => {
    // Files and images already on their way are left to finish.
    const whole = { cancelRefetch: false };
    const files = trpc.session.changes.infiniteQueryFilter({ sessionId });
    const diffs = trpc.session.diff.infiniteQueryFilter({ sessionId });
    const images = trpc.media.diffImages.queryFilter({ sessionId });

    await Promise.all([
      queryClient.invalidateQueries(files, whole),
      // A diff refresh supersedes a pending next page so the first page also reflects the edit.
      queryClient.invalidateQueries(diffs),
      queryClient.invalidateQueries(images, whole),
    ]);
  };

// One pacer per Session, stopped when the Session's Changes are let go.
function useReloadPacer(sessionId: string): ReloadPacer {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const pacer = useMemo(
    () => new ReloadPacer(changesReload(queryClient, trpc, sessionId)),
    [queryClient, trpc, sessionId],
  );

  useEffect(() => pacer.stop, [pacer]);

  return pacer;
}

function useServerRefresh({ sessionId, open, revision }: ChangesScope): void {
  const pacer = useReloadPacer(sessionId);
  const connected = useConnectionState() === 'open';
  const watching = open && connected;

  useEffect(() => {
    if (!watching) pacer.stop();
  }, [pacer, watching]);

  useEffect(() => {
    if (watching) pacer.request();
  }, [pacer, watching, revision]);
}

// A side's address on this Device: undefined until a paired Server's copy arrives, null for a side the file lacks.
function useImageSide(
  blob: BlobRef | null | undefined,
): ImageSide | null | undefined {
  const uri = useBlobRefUri(useBlobUrl(), blob ?? undefined);

  if (!blob) return null;

  return uri === '' ? undefined : { uri, bytes: blob.bytes };
}

// The Server stores each side as a Blob named by its bytes; the Changes reload asks again when the Checkout changes.
function useServerFileImages(
  query: ChangesQuery,
  path: string,
): FileImages | null | undefined {
  const trpc = useTRPC();

  const read = useQuery(
    trpc.media.diffImages.queryOptions(
      { sessionId: query.sessionId, comparison: query.comparison, path },
      { enabled: query.open },
    ),
  );

  const old = useImageSide(read.data?.old);
  const current = useImageSide(read.data?.new);

  if (read.isError) return null;

  if (!read.data || old === undefined || current === undefined)
    return undefined;

  return { old, new: current };
}

// The Server's Changes over tRPC: the files a page at a time, each opened file's diff a page of lines at a time.
export const serverChanges: ChangesSource = {
  useBranches: useServerBranches,
  useFiles: useServerFiles,
  useDiffs: useServerDiffs,
  useRefresh: useServerRefresh,
  useFileImages: useServerFileImages,
};
