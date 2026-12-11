import type { SessionUpdate } from '@repo/contracts';
import type { OperationInputRow } from '@repo/contracts/operations/control';
import { defaultPluginOperationIcon } from '@repo/contracts/plugins/plugin-operations';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTRPC } from '#features/connection';
import type { OperationPresentation } from '../view/operation-call';
import {
  presentCatalogOperation,
  unrecordedPluginOperations,
} from '../view/operation-records';

function catalogEntries(
  results: readonly Pick<UseQueryResult<OperationInputRow[]>, 'data'>[],
): (readonly [string, OperationPresentation])[] {
  return results.flatMap(
    ({ data }) =>
      data?.map(
        ({ id, label, icon }) =>
          [id, { label, icon: icon ?? defaultPluginOperationIcon }] as const,
      ) ?? [],
  );
}

// Successful calls carry their own label. Only ask the Server for Plugin ids whose record is missing.
export function useFeedOperationLabels(
  rows: readonly SessionUpdate[],
): readonly SessionUpdate[] {
  const trpc = useTRPC();

  const ids = useMemo(() => unrecordedPluginOperations(rows), [rows]);

  const entries = useQueries({
    queries: ids.map((id) => ({
      ...trpc.operations.inputSchema.queryOptions({ id }),
      retry: false,
      staleTime: 60_000,
    })),
    combine: catalogEntries,
  });

  return useMemo(() => {
    if (!entries.length) return rows;
    const catalog = new Map<string, OperationPresentation>(entries);

    return rows.map((row) =>
      row.sessionUpdate === 'tool_call_update'
        ? presentCatalogOperation(row, catalog)
        : row,
    );
  }, [rows, entries]);
}
