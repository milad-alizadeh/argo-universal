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
      'List paired Servers. Pass an id as server to agent.list, project.list, session.list, session.new, session.prompt, session.feed, session.get, session.archive, session.unarchive or session.rename.',
    icon: 'app-window',
    params: z.strictObject({}).default({}),
    result: PairedServers,
    tier: 'read',
    policy: 'allow',
    keywords: ['remote', 'device', 'connections'],
  },
} as const satisfies Record<string, OperationDefinition>;
