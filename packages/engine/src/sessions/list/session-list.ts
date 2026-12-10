import type {
  SessionCounts,
  SessionInfo,
  SessionListCompactOutput,
  SessionListInput,
  SessionListOutput,
  SessionListUpdate,
  SessionPullRequestSummary,
  SessionSummary,
} from '@repo/contracts';
import type { Database } from '@repo/db';
import { project } from '@repo/db/schema';
import { inArray } from 'drizzle-orm';
import type { WriterActorRef } from '../../storage';
import type { OpenSessionsActorRef } from '../open-sessions-machine';
import type { ReadSessionPullRequests } from '../session-sources';
import {
  selectSessionChanges,
  selectSessionCounts,
  SessionListObserver,
} from './observation';
import { createSessionListReader } from './reader';
import { sessionListPage, type SessionListOrder } from './session-list-page';

export interface SessionList {
  list: (
    input: SessionListInput,
    options?: { order?: SessionListOrder },
  ) => Promise<SessionListOutput>;
  listCompact: (input: SessionListInput) => Promise<SessionListCompactOutput>;
  listUpdates: (
    signal: AbortSignal | undefined,
  ) => AsyncIterable<SessionListUpdate>;
  counts: (signal: AbortSignal | undefined) => AsyncIterable<SessionCounts>;
}

type ListOptions = {
  database: Database;
  sessions: OpenSessionsActorRef;
  sessionPullRequests?: ReadSessionPullRequests;
};

export function createSessionList(options: ListOptions): SessionList {
  return listProcedures(createObserver(options), options);
}

function createObserver(options: ListOptions): SessionListObserver {
  const writer = (): WriterActorRef =>
    options.sessions.getSnapshot().context.writer;

  return new SessionListObserver({
    ...createSessionListReader({ ...options, writer }),
    sessions: options.sessions,
    writer,
  });
}

function listProcedures(
  observer: SessionListObserver,
  options: ListOptions,
): SessionList {
  return {
    list: async (
      input,
      { order = 'created' } = {},
    ): Promise<SessionListOutput> =>
      sessionListPage(
        input,
        (): SessionInfo[] => informationRows(observer),
        order,
      ),
    listCompact: async (input): Promise<SessionListCompactOutput> => {
      const page = sessionListPage(
        input,
        (): SessionInfo[] => informationRows(observer),
        'activity',
      );

      return toCompactOutput(page, options);
    },
    listUpdates: (signal): AsyncIterable<SessionListUpdate> =>
      observer.watch(signal, selectSessionChanges()),
    counts: (signal): AsyncIterable<SessionCounts> =>
      observer.watch(signal, selectSessionCounts()),
  };
}

function informationRows(
  observer: SessionListObserver,
): SessionListOutput['sessions'] {
  return observer
    .readCachedRows()
    .map((row): typeof row.information => row.information);
}

async function toCompactOutput(
  page: SessionListOutput,
  { database, sessionPullRequests }: ListOptions,
): Promise<SessionListCompactOutput> {
  if (page.sessions.length === 0)
    return { sessions: [], nextCursor: page.nextCursor };

  const projectNames = readProjectNames(
    database,
    page.sessions.map((row) => row.projectId),
  );

  const pullRequests = sessionPullRequests
    ? await sessionPullRequests(
        page.sessions.map(({ sessionId, projectId }) => ({
          sessionId,
          projectId,
        })),
      )
    : new Map<string, SessionPullRequestSummary>();

  return {
    sessions: page.sessions.map((row) =>
      toSummary(row, projectNames, pullRequests),
    ),
    nextCursor: page.nextCursor,
  };
}

function readProjectNames(
  database: Database,
  projectIds: readonly string[],
): Map<string, string> {
  const uniqueIds = [...new Set(projectIds)];

  if (uniqueIds.length === 0) return new Map();

  const rows = database
    .select({ id: project.id, name: project.name })
    .from(project)
    .where(inArray(project.id, uniqueIds))
    .all();

  return new Map(rows.map((row) => [row.id, row.name]));
}

function toSummary(
  row: SessionInfo,
  projectNames: ReadonlyMap<string, string>,
  pullRequests: ReadonlyMap<string, SessionPullRequestSummary>,
): SessionSummary {
  return {
    sessionId: row.sessionId,
    projectId: row.projectId,
    projectName: projectNames.get(row.projectId) ?? row.projectId,
    agent: row.agent,
    status: row.status,
    title: row.title,
    activityAt: row.activityAt,
    branch: row.checkout.branch,
    pullRequest: pullRequests.get(row.sessionId) ?? null,
    archivedAt: row.archivedAt,
  };
}
