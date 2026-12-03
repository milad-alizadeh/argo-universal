export type SessionsLoadState = 'loading' | 'error' | 'ready';

export interface QueryProgress {
  // The first load failed.
  failed: boolean;
  // Still waiting for the first result.
  pending: boolean;
}

// The list waits for every query it draws from, and a failure shows only once nothing is still pending.
export function sessionsLoadState(
  queries: readonly QueryProgress[],
): SessionsLoadState {
  if (queries.some((query) => query.pending)) return 'loading';

  if (queries.some((query) => query.failed)) return 'error';

  return 'ready';
}

/*
 * The list read from every Server the App holds (ADR-0022): it draws once any Server's Sessions are ready, so a Mac
 * that is slow or away never hides the others' rows, and it fails only when every Server did.
 */
export function serversLoadState(
  servers: readonly SessionsLoadState[],
): SessionsLoadState {
  if (servers.includes('ready')) return 'ready';

  if (servers.length === 0 || servers.includes('loading')) return 'loading';

  return 'error';
}
