import {
  agentAccess,
  agentServers,
  registryCache,
  blob,
  feedRow,
  mcpServer,
  mcpSignIn,
  pluginDraft,
  pluginState,
  pluginAccount,
  pluginAccountGrant,
  projectAccount,
  projectMcpServer,
  project,
  run,
  session,
  shell,
  workflow,
  turn,
} from '@repo/db/schema';
import { createSelectSchema } from 'drizzle-orm/zod';

// One Zod schema per table, taken as the columns are (ADR 0013); not exported from the package.
export const projectColumns = createSelectSchema(project);

export const sessionColumns = createSelectSchema(session);

export const turnColumns = createSelectSchema(turn);

export const feedRowColumns = createSelectSchema(feedRow);

export const blobColumns = createSelectSchema(blob);

export const agentServerColumns = createSelectSchema(agentServers);

export const registryCacheColumns = createSelectSchema(registryCache);

export const shellColumns = createSelectSchema(shell);

export const pluginDraftColumns = createSelectSchema(pluginDraft);

export const workflowColumns = createSelectSchema(workflow);

export const runColumns = createSelectSchema(run);

export const pluginStateColumns = createSelectSchema(pluginState);

export const pluginAccountColumns = createSelectSchema(pluginAccount);

export const pluginAccountGrantColumns = createSelectSchema(pluginAccountGrant);

export const projectAccountColumns = createSelectSchema(projectAccount);

export const agentAccessColumns = createSelectSchema(agentAccess);

export const mcpServerColumns = createSelectSchema(mcpServer);

export const mcpSignInColumns = createSelectSchema(mcpSignIn);

export const projectMcpServerColumns = createSelectSchema(projectMcpServer);
