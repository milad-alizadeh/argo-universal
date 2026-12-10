import type {
  AgentUsageLimits,
  UsageLimit,
  UsageLimitsSubject,
} from '@repo/contracts';
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useCallback, useEffect, useState } from 'react';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';

// The Agent's latest Usage limits, and the current minute their resets count down from.
export interface UsageLimitsRead {
  limits: readonly UsageLimit[];
  now: Date;
  // Asks the Server for a fresh reading; the Usage detail calls it each time it opens.
  refresh?: () => void;
  // The Agent account these limits count against, when it is known.
  account?: UsageAccount;
}

export interface UsageAccount {
  // Such as "you@work.com".
  name: string;
  // Such as "Claude Max", shown under the name.
  plan?: string;
  // Opens the Agent's page on the Server the usage came from.
  onManage: () => void;
  // Signs in with another account. Absent when a running Session could not keep its own.
  onSignInWithAnotherAccount?: () => void;
}

const aMinute = 60_000;

// The time now, read again as each minute turns, so "Resets in 2h 14m" changes when the clock does.
function useCurrentMinute(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const untilNextMinute = aMinute - (now.getTime() % aMinute);
    const tick = setTimeout((): void => setNow(new Date()), untilNextMinute);

    return (): void => clearTimeout(tick);
  }, [now]);

  return now;
}

type UsageLimitsInput = UsageLimitsSubject | typeof skipToken;

// The cache key of a skipped read; nothing is ever written under it.
const noSubject: UsageLimitsSubject = { agent: '' };

const keyInput = (input: UsageLimitsInput): UsageLimitsSubject =>
  input === skipToken ? noSubject : input;

// Each change the Server streams replaces the cached Usage limits, on every watching Device.
function useFollowUsageLimits(input: UsageLimitsInput): void {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const key = trpc.agents.usageLimits.queryKey(keyInput(input));

  const subscription = useSubscription(
    trpc.agents.usageLimitsChanges.subscriptionOptions(input, {
      onData: (change: AgentUsageLimits): void => {
        cache.setQueryData(key, change);
      },
    }),
  );

  useResubscribeOnReconnect(subscription);
}

const limitsOf = (read: AgentUsageLimits | undefined): UsageLimit[] =>
  read?.limits ?? [];

// The Agent's Usage limits: read once, then followed; `refresh` asks the Server to read the account again.
export function useUsageLimits(
  subject: UsageLimitsSubject | undefined,
): UsageLimitsRead {
  const trpc = useTRPC();
  const input = subject ?? skipToken;
  const read = useQuery(trpc.agents.usageLimits.queryOptions(input));

  // The fresh reading arrives through `usageLimitsChanges`, so the Operation's answer is ignored.
  const { mutate } = useMutation(trpc.operations.run.mutationOptions());

  const agent = subject?.agent;

  // Stable per Agent, so a Usage detail that stays open asks once, not on each draw.
  const refresh = useCallback((): void => {
    if (agent) mutate({ id: 'agent.getUsage', params: { agent } });
  }, [agent, mutate]);

  useFollowUsageLimits(input);

  return {
    limits: limitsOf(read.data),
    now: useCurrentMinute(),
    refresh: agent ? refresh : undefined,
  };
}
