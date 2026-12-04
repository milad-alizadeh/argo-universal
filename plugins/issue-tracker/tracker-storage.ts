import type { Argo, StorageResult } from '@argo/plugin-kit';
import { issueDetachedTable } from './issue-detached-store';
import {
  issueSessionsTable,
  sessionMethods,
  type IssueLink,
  type IssueSession,
} from './issue-sessions-store';

export type { IssueLink } from './issue-sessions-store';

export type TrackerStorage = {
  selectedTracker: (projectId: string) => Promise<string | null>;
  chooseTracker: (projectId: string, id: string | null) => Promise<void>;
  // Connecting a Session to an Issue again leaves the first time it was attached.
  attachSession: (link: IssueLink) => Promise<void>;
  detachSession: (link: IssueLink) => Promise<void>;
  // Whether the Issue was detached from the Session and not attached since.
  detachedSession: (link: IssueLink) => Promise<boolean>;
  issueSessions: (
    issue: Omit<IssueLink, 'sessionId'>,
  ) => Promise<IssueSession[]>;
  // The Issues these Sessions are attached to, the most recent first.
  sessionLinks: (sessionIds: readonly string[]) => Promise<IssueLink[]>;
  projectIssues: (
    projectId: string,
  ) => Promise<{ projectId: string; number: number }[]>;
  // Every attachment in one Project.
  projectLinks: (projectId: string) => Promise<IssueLink[]>;
};

type Store = {
  argo: Argo;
  trackerExists: (id: string) => boolean;
  ensureTables: () => Promise<StorageResult[]>;
};

export function createTrackerStorage(
  argo: Argo,
  trackerExists: Store['trackerExists'],
): TrackerStorage {
  const store = { argo, trackerExists, ensureTables: createTables(argo) };

  return {
    selectedTracker: (projectId) => selectedTracker(store, projectId),
    chooseTracker: (projectId, id) => chooseTracker(store, projectId, id),
    ...sessionMethods(store),
  };
}

const tableStatements = [
  'CREATE TABLE IF NOT EXISTS tracker_preferences (project_id TEXT PRIMARY KEY, tracker_id TEXT NOT NULL)',
  'DROP TABLE IF EXISTS issue_cache',
  issueSessionsTable,
  issueDetachedTable,
];

function createTables(argo: Argo): Store['ensureTables'] {
  let tables: Promise<StorageResult[]> | undefined;

  const run = (sql: string): Promise<StorageResult> =>
    argo.storage.execute({ sql, params: [], method: 'run' });

  return () => {
    tables ??= Promise.all(tableStatements.map((sql) => run(sql)));

    return tables;
  };
}

async function selectedTracker(
  store: Store,
  projectId: string,
): Promise<string | null> {
  await store.ensureTables();

  const result = await store.argo.storage.execute({
    sql: 'SELECT tracker_id FROM tracker_preferences WHERE project_id = ?',
    params: [projectId],
    method: 'get',
  });

  return validSelection(store, result, projectId);
}

// A `get` answers its row's one column.
async function validSelection(
  store: Store,
  { rows: [stored = null] }: StorageResult,
  projectId: string,
): Promise<string | null> {
  if (kept(store, stored)) return stored;

  await removeSelection(store.argo, projectId);

  return null;
}

const kept = (store: Store, stored: unknown): stored is string | null =>
  stored === null ||
  (typeof stored === 'string' && store.trackerExists(stored));

async function chooseTracker(
  store: Store,
  projectId: string,
  id: string | null,
): Promise<void> {
  await store.ensureTables();

  if (id === null) return removeSelection(store.argo, projectId);

  if (!store.trackerExists(id)) throw new Error('Unknown Issue tracker.');

  await persistSelection(store.argo, projectId, id);
}

async function persistSelection(
  argo: Argo,
  projectId: string,
  id: string,
): Promise<void> {
  await argo.storage.execute({
    sql: 'INSERT INTO tracker_preferences (project_id, tracker_id) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET tracker_id = excluded.tracker_id',
    params: [projectId, id],
    method: 'run',
  });
}

async function removeSelection(argo: Argo, projectId: string): Promise<void> {
  await argo.storage.execute({
    sql: 'DELETE FROM tracker_preferences WHERE project_id = ?',
    params: [projectId],
    method: 'run',
  });
}
