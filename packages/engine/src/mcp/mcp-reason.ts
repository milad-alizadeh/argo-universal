/*
 * What the person is told went wrong, kept to one line. An MCP server, its authorization server and the browser each
 * fail with a stack or a paragraph behind them, and one line is what a failure reported beside a server or a sign-in
 * has room for.
 */
export function reasonOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);

  return message.split('\n')[0] ?? message;
}

/*
 * The same with every cause behind it, for the log: a `fetch` that failed says only that, and its cause says whether
 * the name did not resolve, the certificate was refused or nobody answered.
 */
export function reasonsOf(cause: unknown): string {
  const reason = reasonOf(cause);
  const behind = cause instanceof Error ? cause.cause : undefined;

  return behind === undefined ? reason : `${reason} (${reasonsOf(behind)})`;
}
