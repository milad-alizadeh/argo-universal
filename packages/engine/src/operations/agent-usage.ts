import { setTimeout as delay } from 'node:timers/promises';
import type { AgentServer, UsageLimit } from '@repo/contracts';
import type { AgentUsage, AgentUsageLimit } from '@repo/contracts/operations';
import { accountUsageOf, readAgentServers } from '../agents';
import type { OperationImplementations, OperationsDeps } from './operations';

// An Agent asking about usage waits this long for a due read, then takes what is stored.
const waitMs = 10_000;

const percentPerShare = 100;

// One decimal, so 0.3 reads as 30 and not 30.000000000000004.
const tenths = (share: number): number =>
  Math.round(share * percentPerShare * 10) / 10;

const percentOf = ({ measure }: UsageLimit): number | undefined => {
  if (measure.kind === 'fraction') return tenths(measure.used);

  if (measure.kind === 'budget' && measure.entitled > 0)
    return tenths(measure.used / measure.entitled);

  return undefined;
};

const limitOf = (limit: UsageLimit): AgentUsageLimit => {
  const usedPercent = percentOf(limit);

  return {
    label: limit.label,
    ...(limit.model && { model: limit.model }),
    ...(limit.window && { window: limit.window }),
    capacity: limit.capacity,
    ...(usedPercent !== undefined && { usedPercent }),
    ...(limit.resetsAt && { resetsAt: limit.resetsAt }),
    observedAt: limit.observedAt,
  };
};

const newest = (limits: readonly UsageLimit[]): string | undefined =>
  limits
    .map(({ observedAt }) => observedAt)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];

const canRead = (server: AgentServer): boolean =>
  accountUsageOf({ registryId: server.id, env: server.env }) !== undefined;

async function waitForReads(reads: Promise<unknown>): Promise<void> {
  const timer = new AbortController();

  await Promise.race([
    reads,
    delay(waitMs, undefined, { signal: timer.signal }).catch(() => {}),
  ]);
  timer.abort();
}

export function createAgentUsageOperations(
  deps: OperationsDeps,
): Pick<OperationImplementations, 'agent.getUsage'> {
  return {
    'agent.getUsage': async ({ agent }) => {
      const { usageLimits, accountUsage } =
        deps.sessionConnections.acpResources();

      const servers = readAgentServers(deps.database).filter(
        ({ id }) => !agent || id === agent,
      );

      await waitForReads(
        Promise.all(
          servers
            .filter(canRead)
            .map((server) => accountUsage.refreshNow(server.id)),
        ),
      );

      return servers.map((server): AgentUsage => {
        const { limits } = usageLimits.read({ agent: server.id });
        const observedAt = newest(limits);
        const label = usageLimits.owner(server.id)?.account?.label;

        return {
          agent: server.id,
          name: server.name,
          ...(label && { account: label }),
          ...(observedAt && { observedAt }),
          reported: limits.length > 0 || canRead(server),
          limits: limits.map(limitOf),
        };
      });
    },
  };
}
