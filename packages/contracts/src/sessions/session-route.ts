export const sessionRoute = '/sessions/[id]';

// The initial URL reopens a Session with its Server. Other params can carry transient input.
export function sessionRelaunchPath(
  pathname: string,
  server: string | null,
): string | undefined {
  if (
    !server ||
    !/^\/sessions\/[^/#]+$/.test(pathname) ||
    pathname === '/sessions/new'
  )
    return undefined;

  return `${pathname}?${new URLSearchParams({ server })}`;
}

/*
 * The query that opens New Session to start a Conversation at once. It names no Server, Project or Agent, so New
 * Session's own defaults apply.
 */
export const startConversationParam = {
  name: 'conversation',
  value: 'start',
} as const;

// New Session opened to start a Conversation: the path the iOS App Shortcut opens under the App's link scheme.
export const startConversationPath = `/sessions/new?${startConversationParam.name}=${startConversationParam.value}`;

/*
 * New Session opened by the Start Session App Shortcut. The link carries only the id of a request the Shortcut left
 * in the App's own Caches, at `session-requests/<id>/request.json` with its files beside it, so a link from anywhere
 * else can never send a Prompt or attach a file.
 */
export const sessionRequestParam = 'request';

export const sessionRequestsFolder = 'session-requests';

export const sessionRequestFile = 'request.json';

export const sessionRequestPath = (id: string): string =>
  `/sessions/new?${sessionRequestParam}=${id}`;
