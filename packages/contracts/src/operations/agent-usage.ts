import { z } from 'zod';
import { UsageLimit } from '../agents/usage-limits';

// One Usage limit as an Agent reads it. `usedPercent` is left out when the Agent reported no share, so unknown is never 0.
export const AgentUsageLimit = z.strictObject({
  label: UsageLimit.shape.label,
  model: UsageLimit.shape.model,
  window: UsageLimit.shape.window,
  capacity: UsageLimit.shape.capacity,
  usedPercent: z.number().min(0).optional(),
  resetsAt: UsageLimit.shape.resetsAt,
  observedAt: UsageLimit.shape.observedAt,
});

export type AgentUsageLimit = z.infer<typeof AgentUsageLimit>;

// One Installed Agent's Usage limits: `observedAt` is the newest of its limits, and `reported` is false when Argo has no reading and no reader for it.
export const AgentUsage = z.strictObject({
  agent: z.string().min(1),
  name: z.string(),
  // The label of the Agent account these were read under, such as "Claude Max".
  account: z.string().optional(),
  observedAt: UsageLimit.shape.observedAt.optional(),
  reported: z.boolean(),
  limits: z.array(AgentUsageLimit),
});

export type AgentUsage = z.infer<typeof AgentUsage>;

export const agentUsageOperations = {
  'agent.getUsage': {
    id: 'agent.getUsage',
    label: 'Read Usage limits',
    icon: 'agent',
    description:
      "Read each Agent's Usage limits. Pass agent for one Installed Agent. Use it for usage questions and before choosing a model or long work. A reading over a minute old is refreshed first, for up to 10 seconds; each limit's observedAt says when it was read.",
    params: z.strictObject({ agent: z.string().min(1).optional() }).default({}),
    result: z.array(AgentUsage),
    tier: 'read',
    policy: 'allow',
    keywords: ['usage', 'limits', 'quota', 'weekly', 'model', 'rate limit'],
  },
} as const;
