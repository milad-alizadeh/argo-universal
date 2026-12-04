import { WireNode } from '@repo/contracts/plugins/wire';
import type { experimental_createQueryPersister } from '@tanstack/query-persist-client-core';
import {
  hashKey,
  type DataTag,
  type QueryClient,
  type UnusedSkipTokenOptions,
  queryOptions,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { loadingTreeKeyPrefix } from '../../../query-cache';
import { loadingTree } from '../utils/loading-tree';

export interface LoadingPage {
  pluginId: string;
  path: string;
  projectId?: string;
}

// What a loading page draws under: its kept tree, null when it has none, or `reading` while this Device looks.
export type LoadingTreeRead = WireNode | null | 'reading';

// The Skeleton's first rows, kept apart by Plugin, Project and Page, in one Server's QueryClient.
const keyOf = ({ pluginId, path, projectId }: LoadingPage) =>
  [...loadingTreeKeyPrefix, pluginId, projectId ?? null, path] as const;

type LoadingTreePersister = Pick<
  ReturnType<typeof experimental_createQueryPersister>,
  'retrieveQuery' | 'persistQueryByKey'
>;

const persisters = new WeakMap<QueryClient, LoadingTreePersister>();

export function keepLoadingTrees(
  client: QueryClient,
  persister: LoadingTreePersister,
): void {
  persisters.set(client, persister);
}

type TreeKey = ReturnType<typeof keyOf>;

type TreeQuery = UnusedSkipTokenOptions<
  WireNode | null,
  Error,
  WireNode | null,
  TreeKey
> & { queryKey: DataTag<TreeKey, WireNode | null, Error> };

export function loadingTreeQuery(page: LoadingPage): TreeQuery {
  return queryOptions({
    queryKey: keyOf(page),
    queryFn: async ({ client, queryKey }): Promise<WireNode | null> => {
      const saved = await persisters
        .get(client)
        ?.retrieveQuery(hashKey(queryKey));

      const parsed = WireNode.safeParse(saved);

      return client.getQueryData<WireNode>(queryKey) ?? parsed.data ?? null;
    },
    staleTime: Infinity,
    // This Device's storage answers while the Server is unreachable.
    networkMode: 'always',
  });
}

export function useLoadingTree(page: LoadingPage): LoadingTreeRead {
  const { data, isPending } = useQuery(loadingTreeQuery(page));

  return isPending ? 'reading' : (data ?? null);
}

// A loading tree larger than this, in characters, is a page with more than rows in it.
const largestLoadingTree = 65_536;

export function keep(
  client: QueryClient,
  page: LoadingPage,
  root: WireNode,
): void {
  const tree = loadingTree(root);

  if (JSON.stringify(tree).length > largestLoadingTree) return;

  const queryKey = keyOf(page);
  client.setQueryData(queryKey, tree);
  const persister = persisters.get(client);

  void persister?.persistQueryByKey(queryKey, client).catch(() => {});
}

export function useKeepLoadingTree(
  { pluginId, path, projectId }: LoadingPage,
  root: WireNode | null,
): void {
  const client = useQueryClient();

  useEffect(() => {
    if (root) keep(client, { pluginId, path, projectId }, root);
  }, [client, pluginId, path, projectId, root]);
}
