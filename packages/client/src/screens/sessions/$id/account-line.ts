import type { AgentAccount } from '@repo/contracts';

// `{label} · {email or organization}`; an Agent that names no account, or reports `unknown`, has no line.
export function accountLine(
  read: AgentAccount | undefined,
): string | undefined {
  if (!read?.account || read.state === 'unknown') return undefined;

  const { label, email, organization } = read.account;

  return [label, email ?? organization].filter(Boolean).join(' · ');
}
