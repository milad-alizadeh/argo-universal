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
