import { z } from 'zod';
import {
  AgentServerEnvironment,
  AgentSuggestionModel,
  RegistryAgentId,
  SuggestionModelChoice,
} from '../agents/servers';
import type { OperationDefinition } from './index';
import { ServerTarget } from './paired-servers';
import { InstalledAgentResult, RegistryResult } from './registry-results';

export const registryOperations = {
  'registry.get': {
    id: 'registry.get',
    label: 'Read Registry',
    icon: 'registry',
    description:
      'Read available Agents from the cached ACP Registry and their launch support.',
    params: z.strictObject({}).default({}),
    result: RegistryResult,
    tier: 'read',
    policy: 'allow',
    keywords: ['agents', 'catalog', 'available'],
  },
  'registry.refresh': {
    id: 'registry.refresh',
    label: 'Refresh Registry',
    icon: 'retry',
    description:
      'Fetch the latest ACP Registry and replace the cached available Agents.',
    params: z.strictObject({}).default({}),
    result: RegistryResult,
    tier: 'act',
    policy: 'allow',
    keywords: ['agents', 'catalog', 'reload'],
  },
  'registry.sync': {
    id: 'registry.sync',
    label: 'Sync Registry',
    icon: 'retry',
    description:
      'Fetch the ACP Registry when the cached copy is stale, then list available Agents.',
    params: z.strictObject({}).default({}),
    result: RegistryResult,
    tier: 'act',
    policy: 'allow',
    keywords: ['agents', 'catalog', 'cache'],
  },
  'agent.list': {
    id: 'agent.list',
    label: 'List Installed Agents',
    icon: 'agent',
    description: 'List Installed Agents and their saved launch environment.',
    params: z.strictObject({ server: ServerTarget }).default({}),
    result: z.array(InstalledAgentResult),
    tier: 'read',
    policy: 'allow',
    keywords: ['installed', 'saved', 'models'],
  },
  'agent.install': {
    id: 'agent.install',
    label: 'Install Agent',
    icon: 'add',
    description:
      'Install a Registry Agent by id so it is available for new Sessions.',
    params: RegistryAgentId,
    result: z.null(),
    tier: 'act',
    policy: 'allow',
    keywords: ['registry', 'add', 'download'],
  },
  'agent.remove': {
    id: 'agent.remove',
    label: 'Remove Agent',
    icon: 'delete',
    description:
      'Remove an Installed Agent and close its pooled Agent connections.',
    params: RegistryAgentId,
    result: z.null(),
    tier: 'confirm',
    policy: 'ask',
    keywords: ['uninstall', 'delete', 'registry'],
  },
  'agent.setEnvironment': {
    id: 'agent.setEnvironment',
    label: 'Set Agent Environment',
    icon: 'settings',
    description:
      'Set an Installed Agent’s launch environment. The next Session uses it after pooled connections close.',
    params: RegistryAgentId.extend({ env: AgentServerEnvironment }),
    result: z.null(),
    tier: 'act',
    policy: 'allow',
    keywords: ['env', 'variables', 'launch', 'settings'],
  },
  'agent.getSuggestionModels': {
    id: 'agent.getSuggestionModels',
    label: 'Read Suggestion Models',
    icon: 'thinking',
    description:
      'List each Installed Agent’s model for Follow-up suggestions, and the models it last offered.',
    params: z.strictObject({}).default({}),
    result: z.array(AgentSuggestionModel),
    tier: 'read',
    policy: 'allow',
    keywords: ['follow-up', 'prediction', 'model', 'settings'],
  },
  'agent.setSuggestionModel': {
    id: 'agent.setSuggestionModel',
    label: 'Set Suggestion Model',
    icon: 'thinking',
    description:
      'Choose the model an Installed Agent predicts Follow-up suggestions with.',
    params: RegistryAgentId.extend({ choice: SuggestionModelChoice }),
    result: z.null(),
    tier: 'act',
    policy: 'allow',
    keywords: ['follow-up', 'prediction', 'model', 'settings'],
  },
} as const satisfies Record<string, OperationDefinition>;
