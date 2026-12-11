import type { InfiniteData } from '@tanstack/react-query';
import {
  type ListedSession,
  type ScopedSession,
  type SessionScope,
  scopeSession,
} from './merged-server-sessions';

// The Sessions one Server's pages hold, as that Server knows them and as the merged list keys them (ADR-0022).
export interface ServerSessionRows<Session extends ListedSession> {
  sessions: Session[];
  scoped: ScopedSession<Session>[];
}

/*
 * The query's `select`: a page can list a Session twice, and every Session is keyed to its Server for the merged list.
 * TanStack shares a select's result with the last one, so a Session that did not change keeps its object, and its row,
 * which is memoised on it, is not drawn again while other Sessions stream.
 */
export const selectServerSessions =
  <Session extends ListedSession>(scope: SessionScope) =>
  ({
    pages,
  }: InfiniteData<{ sessions: Session[] }>): ServerSessionRows<Session> => {
    const sessions = [
      ...new Map(
        pages
          .flatMap((page) => page.sessions)
          .map((session) => [session.sessionId, session]),
      ).values(),
    ];

    return {
      sessions,
      scoped: sessions.map((session) => scopeSession(session, scope)),
    };
  };
