import { z } from 'zod';
import type { IconName } from '../kit-symbols';
import { agentAccessOperations } from './agent-access';
import { agentAccountOperations } from './agent-account';
import { agentUsageOperations } from './agent-usage';
import { appOperations } from './app';
import { autoCompactOperations } from './auto-compact';
import { chartOperations } from './chart';
import { conversationOperations } from './conversation';
import { conversationDeviceOperations } from './conversation-devices';
import { conversationSettingsOperations } from './conversation-settings';
import { diagramOperations } from './diagram';
import type { ImageVisibility } from './image-visibility';
import { mcpOAuthOperations } from './mcp-oauth';
import { mcpServerOperations } from './mcp-servers';
import { mcpSignInOperations } from './mcp-sign-ins';
import type { OperationTier, OperationPolicy } from './metadata';
import { notificationOperations } from './notifications';
import { pairedServerOperations } from './paired-servers';
import { pluginOperations } from './plugins';
import { projectScheduleOperations } from './project-schedules';
import { projectOperations } from './projects';
import { readerOperations } from './readers';
import { registryOperations } from './registry';
import { runOperations } from './runs';
import { operationJsonSchema } from './schema-json';
import { sessionOperations } from './sessions';
import { simulatorOperations } from './simulators';
import { terminalOperations } from './terminals';
import { todoListOperations } from './todo-list';
import { voiceOperations } from './voice';

export { AgentAccess, OperationGrant } from './agent-access';

export { AgentUsage, AgentUsageLimit } from './agent-usage';

export { appOperations, AppOpenResult } from './app';

export {
  AppScreenshotResult,
  ScreenCaptureAnswer,
  maxMobileScreenImageLength,
  maxScreenShareEndDetail,
  ScreenImage,
  ScreenRequester,
  ScreenShareEnd,
  ScreenShareState,
  ScreenSightReply,
  ScreenSource,
  ScreenSightStreamEvent,
} from './screen-sight';

export {
  OperationExecution,
  OperationRunResponse,
  OperationWaitId,
} from './execution';

export { OperationWorkTarget } from './work';

export {
  discoveryOperation,
  operationFeedRowId,
  OperationRow,
  OperationPolicy,
  OperationTier,
} from './metadata';

export {
  McpProjectServer,
  McpServer,
  McpServerRow,
  mcpServerOperations,
  type CommandMcpServer,
  type HttpsMcpServer,
  type McpServerDefinition,
} from './mcp-servers';

export {
  McpConnected,
  mcpOAuthOperations,
  WellKnownMcpServer,
  wellKnownMcpServers,
} from './mcp-oauth';

export {
  McpServerProject,
  McpServerSignIns,
  McpSignIn,
  McpSignInChoice,
  McpSignInRow,
  mcpSignInOperations,
} from './mcp-sign-ins';

export { NotificationTestResult } from './notifications';

export { readerOperations } from './readers';

export { sessionOperations } from './sessions';

export {
  ProjectSchedule,
  type ProjectScheduleHistoryEntry,
  type ProjectScheduleHistoryPage,
  ProjectScheduleCadence,
  ProjectScheduleInput,
  ProjectScheduleOccurrence,
  ScheduleCalendar,
  ScheduleWeekday,
  projectScheduleOperations,
} from './project-schedules';

export { ProjectAdded, projectOperations } from './projects';

export { runOperations } from './runs';

export { simulatorOperations } from './simulators';

export { terminalOperations } from './terminals';

export interface OperationDefinition {
  id: string;
  label: string;
  icon: IconName;
  description: string;
  params: z.ZodType;
  result: z.ZodType;
  tier: OperationTier;
  policy: OperationPolicy;
  // The Permission request also offers Always allow, which the person can revoke in Settings (ADR-0044).
  alwaysAllowable?: true;
  keywords: readonly string[];
  imageVisibility?: ImageVisibility;
}

export const operations = {
  ...agentAccessOperations,
  ...agentAccountOperations,
  ...agentUsageOperations,
  ...appOperations,
  ...diagramOperations,
  ...chartOperations,
  ...readerOperations,
  ...sessionOperations,
  ...todoListOperations,
  ...autoCompactOperations,
  ...conversationOperations,
  ...conversationSettingsOperations,
  ...conversationDeviceOperations,
  ...voiceOperations,
  ...pluginOperations,
  ...mcpServerOperations,
  ...mcpSignInOperations,
  ...mcpOAuthOperations,
  ...pairedServerOperations,
  ...notificationOperations,
  ...registryOperations,
  ...projectOperations,
  ...projectScheduleOperations,
  ...runOperations,
  ...simulatorOperations,
  ...terminalOperations,
} as const satisfies Record<string, OperationDefinition>;

export const OperationId = z.enum(
  Object.values(operations).map(({ id }) => id),
);

export type OperationId = z.infer<typeof OperationId>;

export type OperationDescription = Omit<
  OperationDefinition,
  'params' | 'result' | 'imageVisibility'
> & {
  params: z.core.JSONSchema.JSONSchema;
  result: z.core.JSONSchema.JSONSchema;
};

export function describeOperation({
  imageVisibility: _imageVisibility,
  ...operation
}: OperationDefinition): OperationDescription {
  return {
    ...operation,
    params: operationJsonSchema(operation.params),
    result: operationJsonSchema(operation.result),
  };
}
