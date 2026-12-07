import {
  matchesTaskSessions,
  type SessionInfo,
  SessionListInput,
  type SessionListOutput,
  type SessionListUpdate,
} from '@repo/contracts';
import type {
  InfiniteData,
  Query,
  QueryClient,
  QueryFilters,
} from '@tanstack/react-query';
import { z } from 'zod';
import { createCoalescedRefetch } from './coalesced-refetch';
import { withoutSessionRows } from './drop-session-list-rows';
import { refreshSessionList } from './refresh-session-list';

type ListPages = InfiniteData<SessionListOutput, unknown>;

type Outcome = 'asks' | 'placed' | 'unaffected';

type ListContext = {
  query: Query;
  input: SessionListInput;
  shown: boolean;
  fetching: boolean;
};

const keyedInput = z.object({ input: SessionListInput.optional() });

// A burst retains the affected queries until the next refresh, without expanding it to the entire procedure.
export function createSessionListUpdater(
  client: QueryClient,
  list: QueryFilters,
): (update: SessionListUpdate) => void {
  const pending = new Set<Query>();

  const refetch = createCoalescedRefetch(() => {
    const batch = new Set(pending);

    pending.clear();

    return refreshSessionList(client, {
      ...list,
      predicate: (query) => batch.has(query),
    });
  });

  return (update) => {
    for (const query of applySessionListUpdate(client, list, update))
      pending.add(query);

    if (pending.size) refetch();
  };
}

/*
 * Applies a live update to the pages the list already holds, and says whether the Server must be asked again.
 * A changed row the list already shows is replaced where it sits, so a Session streaming for a minute costs no request.
 * A matching new row inside the loaded range also appears immediately. A fresh read reconciles page boundaries, removals and filter changes.
 * Pages order by creation, which no update changes, so an older row asks nothing unless a pending read might bring it in.
 */
export function applySessionListUpdate(
  client: QueryClient,
  list: QueryFilters,
  update: SessionListUpdate,
): Query[] {
  return client
    .getQueryCache()
    .findAll(list)
    .filter((query) => applyToQuery(client, query, update) === 'asks');
}

function applyToQuery(
  client: QueryClient,
  query: Query,
  update: SessionListUpdate,
): Outcome {
  const input = keyedInput.safeParse(query.queryKey.at(-1)).data?.input ?? {};

  const sessionId =
    update.type === 'removed' ? update.sessionId : update.session.sessionId;

  if (input.sessionId !== undefined && input.sessionId !== sessionId)
    return 'unaffected';

  const data = client.getQueryData<ListPages | SessionListOutput>(
    query.queryKey,
  );

  const pages = data && ('pages' in data ? data.pages : [data]);

  const context = {
    query,
    input,
    shown:
      pages?.some((page) =>
        page.sessions.some((row) => row.sessionId === sessionId),
      ) ?? false,
    fetching: query.state.fetchStatus !== 'idle',
  };

  if (update.type === 'removed') {
    // An unloaded removal can still change the last page's next cursor.
    return context.shown || context.fetching || pages?.at(-1)?.nextCursor
      ? 'asks'
      : 'unaffected';
  }

  return data && 'pages' in data
    ? applyToPages(client, { ...context, data }, update.session)
    : ordinaryOutcome(context, update.session, data !== undefined);
}

function ordinaryOutcome(
  { input, shown, fetching }: ListContext,
  session: SessionInfo,
  loaded: boolean,
): Outcome {
  // A slow answer may have been read while the row still matched a filter.
  return shown ||
    (loaded && matches(session, input)) ||
    (fetching && matchesListScope(session, input))
    ? 'asks'
    : 'unaffected';
}

function applyToPages(
  client: QueryClient,
  { query, data, input, shown, fetching }: ListContext & { data: ListPages },
  session: SessionInfo,
): Outcome {
  const matching = matches(session, input);

  // A pending page may bring in a row that matched before the update.
  if (!matching && !shown)
    return fetching && matchesListScope(session, input) ? 'asks' : 'unaffected';

  const outcome = matching ? matchedOutcome(data, session, shown) : 'asks';

  if (outcome === 'asks' && (!matching || input.cursor === undefined)) {
    // An older in-flight read could otherwise replace the pages before the reconciliation runs.
    void client.cancelQueries(
      { queryKey: query.queryKey, exact: true },
      { revert: true },
    );
    client.setQueryData(
      query.queryKey,
      matching ? inserted(data, session) : removed(data, session.sessionId),
    );
  }

  if (outcome === 'placed' && !sameAsShown(data, session))
    client.setQueryData(query.queryKey, replaced(data, session));

  // Even for an older row, a pending page may answer from before the update.
  return fetching ? 'asks' : outcome;
}

function removed(data: ListPages, sessionId: string): ListPages {
  const gone = new Set([sessionId]);

  return {
    ...data,
    pages: data.pages.map((page) => withoutSessionRows(page, gone)),
  };
}

function matchedOutcome(
  data: ListPages,
  session: SessionInfo,
  shown: boolean,
): Outcome {
  if (shown) return 'placed';

  return isLoaded(data, session) ? 'asks' : 'unaffected';
}

// What a row shows: everything but when its Session was last written, which no list draws.
const listedFacts = ({ updatedAt: _written, ...facts }: SessionInfo): string =>
  JSON.stringify(facts);

/*
 * A running Session's row moves `updatedAt` about once a second, and an older Server sends each move. Placing one
 * would hand every row of the list a new page and draw the list again, once a second per running Session.
 */
function sameAsShown(data: ListPages, session: SessionInfo): boolean {
  const row = data.pages
    .flatMap((page) => page.sessions)
    .find((listed) => listed.sessionId === session.sessionId);

  return row !== undefined && listedFacts(row) === listedFacts(session);
}

function replaced(data: ListPages, session: SessionInfo): ListPages {
  return {
    ...data,
    pages: data.pages.map((page): SessionListOutput => ({
      ...page,
      sessions: page.sessions.map((row): SessionInfo =>
        row.sessionId === session.sessionId ? session : row,
      ),
    })),
  };
}

// Keep the loaded cursor boundaries until the Server reconciles the pages.
function inserted(data: ListPages, session: SessionInfo): ListPages {
  const index = data.pages.findIndex((page) =>
    sortsBefore(session, page.sessions.at(-1)),
  );

  const destination = index === -1 ? data.pages.length - 1 : index;

  return {
    ...data,
    pages: data.pages.map((page, pageIndex) =>
      pageIndex === destination
        ? {
            ...page,
            sessions: [...page.sessions, session].sort((a, b) =>
              creationOrder(b, a),
            ),
          }
        : page,
    ),
  };
}

// Whether the list would show the row among the pages loaded: every page is loaded, or it sorts at or before the last row loaded.
function isLoaded(data: ListPages, session: SessionInfo): boolean {
  const last = data.pages.at(-1);

  return !last?.nextCursor || sortsBefore(session, last.sessions.at(-1));
}

function sortsBefore(
  session: SessionInfo,
  end: SessionInfo | undefined,
): boolean {
  return end === undefined || creationOrder(session, end) > 0;
}

// Newest created first, as the Server pages, so a later creation sorts before; ties break by the higher id.
function creationOrder(session: SessionInfo, end: SessionInfo): number {
  const time = session.createdAt - end.createdAt;

  if (time !== 0 || session.sessionId === end.sessionId) return time;

  return session.sessionId > end.sessionId ? 1 : -1;
}

type Filter = (session: SessionInfo, input: SessionListInput) => boolean;

// The Server filters a list to its Project and task scope before applying mutable row filters.
function matchesListScope(
  session: SessionInfo,
  input: SessionListInput,
): boolean {
  return (
    (input.projectId === undefined || session.projectId === input.projectId) &&
    matchesTaskSessions(session, input)
  );
}

const filters: readonly Filter[] = [
  matchesListScope,
  (session, { archived }): boolean =>
    archived === undefined || (session.archivedAt !== null) === archived,
  (session, { query }): boolean =>
    query === undefined ||
    session.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
];

function matches(session: SessionInfo, input: SessionListInput): boolean {
  return filters.every((filter): boolean => filter(session, input));
}
