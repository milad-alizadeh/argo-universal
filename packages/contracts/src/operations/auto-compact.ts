import { z } from 'zod';
import { AutoCompactSetting } from '../sessions/auto-compact';
import type { OperationDefinition } from './index';

// When Sessions compact on their own (ADR-0081): read by anyone, changed by the person.
export const autoCompactOperations = {
  'agent.getAutoCompact': {
    id: 'agent.getAutoCompact',
    label: 'Read Auto-compact setting',
    icon: 'compaction',
    description:
      'Read the context token count at which Sessions compact on their own, or null for each Agent’s default.',
    params: z.strictObject({}).default({}),
    result: AutoCompactSetting,
    tier: 'read',
    policy: 'allow',
    keywords: ['settings', 'compact', 'compaction', 'context', 'tokens'],
  },
  'agent.setAutoCompact': {
    id: 'agent.setAutoCompact',
    label: 'Change Auto-compact setting',
    icon: 'compaction',
    description:
      'Set the context token count at which Sessions compact on their own, or null to leave each Agent its default.',
    params: AutoCompactSetting,
    result: AutoCompactSetting,
    tier: 'act',
    policy: 'allow',
    keywords: ['settings', 'compact', 'compaction', 'context', 'threshold'],
  },
} as const satisfies Record<string, OperationDefinition>;
