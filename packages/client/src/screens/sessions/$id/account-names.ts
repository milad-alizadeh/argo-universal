import type { AgentAccount } from '@repo/contracts';

export interface AccountNames {
  // The email or organization, or the plan when the Agent names nothing else.
  name: string;
  // The plan, such as "Claude Team", under a name it does not repeat.
  plan?: string;
}

// An Agent that names no account, or reports `unknown`, has no names.
export function accountNames(
  read: AgentAccount | undefined,
): AccountNames | undefined {
  if (!read?.account || read.state === 'unknown') return undefined;

  const { label, email, organization } = read.account;
  const name = email ?? organization;

  if (name) return label ? { name, plan: label } : { name };

  return label ? { name: label } : undefined;
}
