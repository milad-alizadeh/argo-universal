import { z } from 'zod';
import { sessionColumns, turnColumns } from '../columns';
import { PermissionOptionKind } from '../feed/tool-call';
import { ChangesSummary } from './changes';
import { PendingElicitation } from './elicitation';
import { SessionInfo } from './list';
import { PromptQueue, emptyPromptQueue } from './prompt-queue';
import { SessionConfigOption } from './set-config-option';
import { Shell } from './shells';
import { Subagent } from './subagent';
import { Workflow } from './workflow';

export * from './elicitation';

const SessionState = z.enum(['running', 'idle', 'requires_action']);

// ACP `usage_update`: reported context or a scoped upstream proxy.
export const ContextUsage = z.strictObject({
  used: z.int(),
  size: z.int(),
  scope: z.enum(['model-call', 'unverified']).optional(),
  breakdown: z
    .array(z.strictObject({ label: z.string(), tokens: z.int().nonnegative() }))
    .optional(),
  cost: z
    .strictObject({
      amount: z.number(),
      currency: z.string(),
    })
    .optional(),
});

export type ContextUsage = z.infer<typeof ContextUsage>;

// ACP `PermissionOption`: the Agent names its own option ids.
export const PermissionOption = z.strictObject({
  optionId: z.string(),
  name: z.string(),
  kind: PermissionOptionKind,
});

export type PermissionOption = z.infer<typeof PermissionOption>;

export const permissionOptions: PermissionOption[] = [
  { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
  { optionId: 'reject_once', name: 'Deny', kind: 'reject_once' },
];

// A Permission request, after ACP `session/request_permission`; `requestId` is Argo's id for this one request.
export const PendingPermission = z.strictObject({
  requestId: z.string(),
  toolCallId: z.string(),
  title: z.string(),
  operation: z
    .strictObject({
      id: z.string(),
      description: z.string(),
      input: z.string(),
    })
    .optional(),
  // The plan text when the request asks to leave plan mode (ACP `switch_mode` Tool call content).
  plan: z.string().optional(),
  options: z
    .array(PermissionOption)
    .min(1)
    .refine(
      (options): boolean =>
        new Set(options.map((option): string => option.optionId)).size ===
        options.length,
      'Offer each option id once',
    ),
});

export type PendingPermission = z.infer<typeof PendingPermission>;

// Which step of the live header order produced its text.
export const LiveHeaderSource = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('request') }),
  z.strictObject({ type: z.literal('retry') }),
  z.strictObject({ type: z.literal('thought') }),
  z.strictObject({ type: z.literal('tool_call'), toolCallId: z.string() }),
  z.strictObject({ type: z.literal('working') }),
]);

export type LiveHeaderSource = z.infer<typeof LiveHeaderSource>;

// One line for what the Agent is doing; `startedAt` is the running Turn's start, null when no Turn runs.
export const LiveHeader = z.strictObject({
  text: z.string(),
  source: LiveHeaderSource,
  startedAt: turnColumns.shape.startedAt.nullable(),
});

export type LiveHeader = z.infer<typeof LiveHeader>;

const maximumFollowUpLength = 1000;

export const FollowUpSuggestion = z.strictObject({
  turnId: turnColumns.shape.id,
  text: z.string().max(maximumFollowUpLength).nullable(),
});

export type FollowUpSuggestion = z.infer<typeof FollowUpSuggestion>;

// The account a Session runs on, set only when it is not the one its Agent is signed in to now (ADR-0080). `name` is display only, null when unknown (ADR-0079).
export const EarlierAccount = z.strictObject({
  name: z.string().nullable(),
});

export type EarlierAccount = z.infer<typeof EarlierAccount>;

// The live state of a Session that is not a Feed row. The Server holds it in memory, so only stored fields derive from columns (ADR 0013).
export const SessionSnapshot = z.strictObject({
  ...SessionInfo.pick({
    projectId: true,
    agent: true,
    title: true,
    titleSource: true,
    archivedAt: true,
    checkout: true,
  }).shape,
  startedBySessionId: sessionColumns.shape.startedBySessionId.default(null),
  promptQueue: PromptQueue.default(emptyPromptQueue),
  queueHolds: z.array(z.string()).default([]),
  canSteer: z.boolean().optional(),
  state: SessionState,
  liveHeader: LiveHeader.nullable(),
  activeTurnId: turnColumns.shape.id.nullable(),
  followUpSuggestion: FollowUpSuggestion.nullable().optional(),
  // Older Servers omit it; absent or null means the Session runs on the account the Agent is signed in to now.
  account: EarlierAccount.nullable().optional(),
  usage: ContextUsage.nullable(),
  pendingPermission: PendingPermission.nullable(),
  pendingElicitation: PendingElicitation.nullable(),
  configOptions: z.array(SessionConfigOption),
  changes: ChangesSummary,
  // Live Checkout refresh signal. Older Servers omit it.
  checkoutRevision: z.int().nonnegative().optional(),
  shells: z.array(Shell).default([]),
  subagents: z.array(Subagent),
  workflows: z.array(Workflow).default([]),
  maxRevision: sessionColumns.shape.maxRevision,
  epoch: sessionColumns.shape.epoch,
});

export type SessionSnapshot = z.infer<typeof SessionSnapshot>;
