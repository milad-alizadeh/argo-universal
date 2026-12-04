import {
  type SessionBranchesOutput,
  type SessionComparison,
  sessionDiffPageLines,
} from '@repo/contracts';
import { useEffect, useMemo } from 'react';
import type { ChangesDiffReads } from '../view/changes-view-props';
import type { ChangesQuery, ChangesSource, FilesPages } from './changes-source';
import {
  type MemoryCatalog,
  memoryDiffPages,
  memoryFilesPage,
} from './memory-pages.mocks';
import { usePaging } from './memory-paging.mocks';

export { diffLinesPerPage } from './changes-source';

export type { MemoryCatalog } from './memory-pages.mocks';

const listOf = (comparison: SessionComparison, path = ''): string =>
  `${JSON.stringify(comparison)}:${path}`;

const ignore = (): void => {};

const unanswered: FilesPages = { more: false, loadMore: ignore };

function filesPages(
  catalog: MemoryCatalog,
  files: NonNullable<ReturnType<MemoryCatalog['files']>>,
  count: number,
): Omit<FilesPages, 'loadMore'> {
  const pages = Array.from({ length: count }, (_, index) =>
    memoryFilesPage(files, index, catalog),
  );

  return {
    pages,
    error: catalog.loadError,
    more: typeof pages.at(-1)?.nextCursor === 'number',
  };
}

// Like a query's data, the pages keep one identity until another arrives.
const usePagesOnce = (
  catalog: MemoryCatalog,
  files: ReturnType<MemoryCatalog['files']>,
  count: number,
): Omit<FilesPages, 'loadMore'> | undefined =>
  useMemo(
    () => files && filesPages(catalog, files, count),
    [catalog, files, count],
  );

// The first page of a comparison's files is there at once; each later page arrives as the list asks for it.
function useMemoryFiles(
  catalog: MemoryCatalog,
  query: ChangesQuery,
): FilesPages {
  // A catalog is read afresh on each call, as a Server is: the compiler would keep its first answer.
  'use no memo';

  const paging = usePaging();
  const files = catalog.files(query.comparison);
  const list = listOf(query.comparison);
  const count = paging.answered[list] ?? 1;
  const pages = usePagesOnce(catalog, files, count);

  if (!pages) return { ...unanswered, error: catalog.loadError };

  return { ...pages, loadMore: () => paging.ask(list, count + 1) };
}

function useMemoryDiffs(
  catalog: MemoryCatalog,
  query: ChangesQuery,
  paths: readonly string[],
): ChangesDiffReads {
  'use no memo';

  const paging = usePaging();
  const files = catalog.files(query.comparison);
  const lines = catalog.linesPerPage ?? sessionDiffPageLines;

  const pagesByFile = useMemo(
    () =>
      new Map(files?.map((file) => [file.path, memoryDiffPages(file, lines)])),
    [files, lines],
  );

  useEffect(() => {
    if (query.open)
      for (const path of paths) paging.ask(listOf(query.comparison, path), 1);
  });

  const diffs = Object.fromEntries(
    paths.map((path) => {
      const list = listOf(query.comparison, path);
      const count = paging.answered[list] ?? 0;
      const pages = pagesByFile.get(path) ?? [];

      return [
        path,
        {
          pages: pages.slice(0, count),
          loading: count === 0 || (paging.asked[list] ?? 0) > count,
          more: count < pages.length,
        },
      ];
    }),
  );

  return {
    diffs,
    onLoadDiff: (path, pages) =>
      paging.ask(listOf(query.comparison, path), pages),
  };
}

const branchesOf = (catalog: MemoryCatalog): SessionBranchesOutput => ({
  branches: (catalog.branches ?? []).map((name) => ({ name, ref: name })),
});

/*
 * A stand-in for the Server that holds a catalog in memory: the files arrive a page at a time, and each opened file's
 * diff a page of lines at a time, a moment after the list asks. A comparison's first page of files is there at once,
 * open or not; no diff page is asked for while the Changes are closed.
 */
export function memoryChanges(catalog: MemoryCatalog): ChangesSource {
  return {
    useBranches: () => ({ data: branchesOf(catalog), pending: false }),
    useFiles: (query) => useMemoryFiles(catalog, query),
    useDiffs: (query, paths) => useMemoryDiffs(catalog, query, paths),
    useRefresh: ignore,
    useFileImages: (_query, path) => catalog.images?.[path] ?? null,
  };
}
