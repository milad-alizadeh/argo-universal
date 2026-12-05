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
