import type { AgentAccount } from '@repo/contracts';
import type { UsageAccount } from '#features/agents';

// The email or organization, with the plan beneath; the plan is the name when the Agent names nothing else.
export type AccountNames = Pick<UsageAccount, 'name' | 'plan'>;

// An Agent that names no account, or reports `unknown`, has no names.
export function accountNames(read?: AgentAccount): AccountNames | undefined {
  if (!read?.account || read.state === 'unknown') return undefined;

  const { label, email, organization } = read.account;
  const name = email ?? organization;

  if (name) return label ? { name, plan: label } : { name };

  return label ? { name: label } : undefined;
}
