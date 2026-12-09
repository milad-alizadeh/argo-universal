import type { AgentAccount, UsageLimitsSubject } from '@repo/contracts';
import {
  type UsageAccount,
  type UsageLimitsRead,
  useAgentAccount,
  useUsageLimits,
} from '#features/agents';
import { useLookAtForNavigation } from '#features/servers';
import { useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { accountNames } from './account-names';

function useUsageAccount(
  account: AgentAccount | undefined,
): UsageAccount | undefined {
  const look = useLookAtForNavigation();
  const navigate = useNavigate();
  const { id: serverId } = useServerScope();
  const names = accountNames(account);

  if (!account || !names) return undefined;

  return {
    ...names,
    onManage: () =>
      look(serverId, () => navigate(`/settings/agents/${account.agent}`)),
  };
}

// The Usage detail's limits and the account they count against; the account is read only once there are limits to show.
export function useUsageDetail(
  subject: UsageLimitsSubject | undefined,
): UsageLimitsRead {
  const usage = useUsageLimits(subject);

  const { account } = useAgentAccount(
    usage.limits.length > 0 ? subject?.agent : undefined,
  );

  return { ...usage, account: useUsageAccount(account) };
}
