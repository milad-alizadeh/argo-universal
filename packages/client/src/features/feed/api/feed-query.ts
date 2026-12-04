import { keptForMs } from '../../../kept-for';
import { serverKey } from '../../../lib/product/server-key';

// The subscription keeps a Feed current, so it never goes stale on a clock; it is kept long enough that a Session seen today opens from here.
const feedKeptMs = keptForMs;

export const feedKeyPrefix = (serverId: string): readonly unknown[] =>
  serverKey(serverId, 'feed', 'window');

export const snapshotKeyPrefix = (serverId: string): readonly unknown[] =>
  serverKey(serverId, 'feed', 'snapshot');

// The merged window of one Session's Feed: its epoch, revision, rows, older history and Plan.
export const feedKey = (
  serverId: string,
  cacheId: string,
): readonly unknown[] => [...feedKeyPrefix(serverId), cacheId];

// The Session a Feed or snapshot key belongs to; the id is the fourth part of both, after the Server.
export function sessionIdOf(queryKey: readonly unknown[]): string | undefined {
  const id = queryKey[3];

  return typeof id === 'string' ? id : undefined;
}

// The Session's status snapshot, written beside its rows.
export const snapshotKey = (
  serverId: string,
  cacheId: string,
): readonly unknown[] => [...snapshotKeyPrefix(serverId), cacheId];

// Registered once on the App's QueryClient; the reducer already makes new objects only for rows that changed.
export const feedQueryDefaults = {
  staleTime: Infinity,
  gcTime: feedKeptMs,
  structuralSharing: false,
} as const;

// Snapshots are plain data, so an equal one keeps the held object.
export const snapshotQueryDefaults = {
  staleTime: Infinity,
  gcTime: feedKeptMs,
} as const;

export const feedPageSize = 150;
