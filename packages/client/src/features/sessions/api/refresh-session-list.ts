import type { Query, QueryClient, QueryFilters } from '@tanstack/react-query';

const ignore = (): void => {};

const hasRows = (query: Query): boolean => query.state.data !== undefined;

/*
 * A live update refreshes the list by replacing any fetch already in flight, never by joining one.
 * Such a fetch asked the Server before the update happened, so it answers without it, and because
 * React Query takes its success for the refresh, nothing is left to correct the list: a row stays
 * missing, or keeps a title it was renamed out of, for as long as the page stays open.
 * `invalidateQueries` alone does not do that: `Query.fetch` cancels for `cancelRefetch` only a list
 * that has rows, and joins the fetch of one that has none.
 * A list with rows has its fetch cancelled first; `revert` keeps the rows it shows, and its holders,
 * such as the persister restoring the list from the Device, get them back rather than a rejection.
 * A list with no rows yet, such as a fresh Server's, has nothing to revert to: a cancel would reject
 * every holder of that fetch with a `CancelledError`, which one that never handles it reports as
 * uncaught. So its fetch is left to answer, and the list asks again after it.
 * `createCoalescedRefetch` is what keeps a burst of updates from asking once per update.
 */
export async function refreshSessionList(
  client: QueryClient,
  list: QueryFilters,
): Promise<void> {
  const matches = (query: Query): boolean => list.predicate?.(query) ?? true;

  const empty = client
    .getQueryCache()
    .findAll(list)
    .filter((query) => !hasRows(query));

  await client.cancelQueries(
    { ...list, predicate: (query) => matches(query) && hasRows(query) },
    { revert: true },
  );
  await Promise.all(
    empty.map((query) => query.promise?.catch(ignore) ?? Promise.resolve()),
  );
  await client.invalidateQueries(list);
}
