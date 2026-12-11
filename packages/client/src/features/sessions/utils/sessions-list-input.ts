import type { SessionListInput } from '@repo/contracts';
import {
  type SessionsStatus,
  type SessionsView,
  sessionsStatusChoices,
} from '../stores/sessions-view';

// The `archived` filter of a status: whether its Sessions are archived, or `'all'` for both.
const statusArchived = (status: SessionsStatus): SessionListInput['archived'] =>
  sessionsStatusChoices.find((choice) => choice.value === status)?.archived;

// Whether a Session's `archivedAt` matches a `session.list` `archived` filter (`undefined`/`false` excludes archived).
export function matchesArchivedFilter(
  archived: SessionListInput['archived'],
  archivedAt: number | null,
): boolean {
  return archived === 'all' || (archivedAt !== null) === (archived ?? false);
}

// Whether a Session shows under a status, by the same filter `session.list` applies.
export function showsUnderStatus(
  status: SessionsStatus,
  archivedAt: number | null,
): boolean {
  return matchesArchivedFilter(statusArchived(status), archivedAt);
}

// What `session.list` is asked for a view and a search: its status's `archived` filter; an empty search asks for every title.
export function sessionsListInput(
  view: SessionsView,
  query: string,
): Pick<SessionListInput, 'archived' | 'query' | 'taskSessions'> {
  return {
    archived: statusArchived(view.status),
    query: query || undefined,
    taskSessions: query.trim() ? undefined : 'exclude',
  };
}
