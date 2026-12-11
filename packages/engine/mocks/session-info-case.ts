import type {
  AgentMessage,
  LiveHeader,
  PlanUpdate,
  SessionInfo,
  SessionRecord,
  Turn,
  PendingPermission,
  PendingElicitation,
} from '@repo/contracts';

type LiveSession = {
  activeTurnId: string | null;
  activeTurnStartedAt: number | null;
  permissionQueue: readonly PendingPermission[];
  elicitationQueue: readonly PendingElicitation[];
  failure: string | null;
};

export interface SessionInfoFixture {
  row: SessionRecord;
  turns: readonly Turn[];
  message: AgentMessage | undefined;
  hasUnreadAgentMessage: boolean;
  plan: PlanUpdate | undefined;
  live: LiveSession | null;
  liveRunning: boolean;
  feed: { maxRevision: number; activityAt: number } | null;
  liveHeader: LiveHeader | null;
  activeTurnId: string | null;
  subagents: SessionInfo['subagents'];
}
