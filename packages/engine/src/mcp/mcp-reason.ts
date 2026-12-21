/*
 * What the person is told went wrong, kept to one line. An MCP server, its authorization server and the browser each
 * fail with a stack or a paragraph behind them, and one line is what a failure reported beside a server or a sign-in
 * has room for.
 */
export function reasonOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);

  return message.split('\n')[0] ?? message;
}
