import { z } from 'zod';
import type { OperationDefinition } from './index';

export const ForwardedOperationId = z.enum([
  'agent.list',
  'project.list',
  'session.list',
  'session.new',
  'session.prompt',
  'session.feed',
  'session.get',
  'session.archive',
  'session.unarchive',
  'session.rename',
]);

// The forwarded Operations that only read, so a dropped Connection may ask them again; the rest may already have run.
export const ReadForwardedOperationIds: ReadonlySet<
  z.infer<typeof ForwardedOperationId>
> = new Set([
  'agent.list',
  'project.list',
  'session.list',
  'session.get',
  'session.feed',
]);

export const ServerTarget = z.string().min(1).optional();

export const PairedServers = z.array(
  z.strictObject({ id: z.string().min(1), name: z.string().min(1) }),
);

export const ForwardedOperation = z.strictObject({
  id: ForwardedOperationId,
  params: z.json(),
  caller: z.enum(['session', 'user']),
  starterSessionId: z.string().min(1).optional(),
  // The starter's running Turn when it passed `followThrough: true` (ADR-0071).
  starterTurnId: z.string().min(1).optional(),
});

// How much of a delegated Turn's last Agent message its outcome carries.
export const delegatedExcerptLimit = 1600;

// The most outcomes one acknowledgement names.
export const remoteOutcomeIdsLimit = 100;

// One delegated Turn's outcome, as ADR-0054 delivers it; the excerpt is the last Agent message, cut short.
export const DelegatedOutcomeRecord = z.strictObject({
  sourceSessionId: z.string().min(1),
  turnId: z.string().min(1),
  stopReason: z.string().nullable(),
  error: z.json().nullable(),
  messageId: z.string().optional(),
  excerpt: z.string().max(delegatedExcerptLimit).optional(),
});

// A Remote starter's outcome a destination offers to the Paired Device whose Connection carried the Prompt.
export const RemoteOutcome = z.strictObject({
  id: z.string().min(1),
  starterSessionId: z.string().min(1),
  starterTurnId: z.string().min(1),
  title: z.string().min(1),
  outcome: DelegatedOutcomeRecord,
});

// What the App hands its own Server: the outcomes, under the id of the paired Connection that offered them.
export const RemoteOutcomes = z.strictObject({
  serverId: z.string().min(1),
  outcomes: z.array(RemoteOutcome),
});

export const RemoteOutcomeIds = z.strictObject({
  ids: z.array(z.string().min(1)).min(1).max(remoteOutcomeIdsLimit),
});

export const PairedServerRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list') }),
  z.strictObject({
    type: z.literal('run'),
    server: z.string().min(1),
    operation: ForwardedOperation,
  }),
]);

export const PairedServerEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({
    type: z.literal('request'),
    requestId: z.string(),
    request: PairedServerRequest,
  }),
]);

export const PairedServerAnswer = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), result: z.json() }),
  z.strictObject({ ok: z.literal(false), message: z.string() }),
]);

export const PairedServerReply = z.strictObject({
  requestId: z.string(),
  answer: PairedServerAnswer,
});

export type ForwardedOperation = z.infer<typeof ForwardedOperation>;

export type DelegatedOutcomeRecord = z.infer<typeof DelegatedOutcomeRecord>;

export type RemoteOutcome = z.infer<typeof RemoteOutcome>;

export type RemoteOutcomes = z.infer<typeof RemoteOutcomes>;

export type PairedServers = z.infer<typeof PairedServers>;

export type PairedServerAnswer = z.infer<typeof PairedServerAnswer>;

export type PairedServerEvent = z.infer<typeof PairedServerEvent>;

export type PairedServerReply = z.infer<typeof PairedServerReply>;

export type PairedServerRequest = z.infer<typeof PairedServerRequest>;

export const pairedServerOperations = {
  'server.listPaired': {
    id: 'server.listPaired',
    label: 'List paired Servers',
    description:
      'List paired Servers. Pass an id as server to any Operation that takes server?.',
    icon: 'app-window',
    params: z.strictObject({}).default({}),
    result: PairedServers,
    tier: 'read',
    policy: 'allow',
    keywords: ['remote', 'device', 'connections'],
  },
} as const satisfies Record<string, OperationDefinition>;
