import { z } from 'zod';

// A read of one Session's own data, by procedure and the Session it names.
export interface SessionRead {
  path: string;
  sessionId: string | undefined;
}

const sessionPaths = new Set(['feed.page', 'session.get', 'session.open']);

const SessionInput = z.object({ sessionId: z.string() });

// A Session's own reads are counted and left unanswered, as a slow Server leaves them.
export function countSessionRead(
  state: { sessionReads: SessionRead[] },
  { path, input }: { path: string; input: unknown },
): void {
  if (sessionPaths.has(path))
    state.sessionReads.push({
      path,
      sessionId: SessionInput.safeParse(input).data?.sessionId,
    });
}
