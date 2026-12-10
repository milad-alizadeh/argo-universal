import type {
  AnyMessage,
  SessionNotification,
  StateUpdate,
} from '@agentclientprotocol/sdk/unstable';
import { z } from 'zod';

const sessionUpdateMethod = 'session/update';

const vendorMethod = '_x.ai/session/update';

const ToolName = z.object({
  'x.ai/tool': z.object({ name: z.literal('spawn_subagent') }),
});

export const SpawnTool = z.object({
  method: z.literal(sessionUpdateMethod),
  params: z.object({
    sessionId: z.string(),
    update: z.object({
      sessionUpdate: z.enum(['tool_call', 'tool_call_update']),
      toolCallId: z.string().min(1),
      title: z.string().nullish(),
      status: z.string().nullish(),
      rawInput: z
        .object({
          prompt: z.string().nullish(),
          description: z.string().nullish(),
        })
        .nullish(),
      rawOutput: z
        .object({
          output: z.string().nullish(),
          subagent_id: z.string().nullish(),
          subagent_type: z.string().nullish(),
        })
        .nullish(),
      _meta: ToolName,
    }),
  }),
});

export const ToolUpdate = z.object({
  method: z.literal(sessionUpdateMethod),
  params: z.object({
    sessionId: z.string(),
    update: z.object({
      sessionUpdate: z.literal('tool_call_update'),
      toolCallId: z.string(),
      status: z.string().nullish(),
      rawOutput: z
        .object({
          output: z.string().nullish(),
          subagent_id: z.string().nullish(),
          subagent_type: z.string().nullish(),
        })
        .nullish(),
    }),
  }),
});

const Spawned = z.object({
  sessionUpdate: z.literal('subagent_spawned'),
  child_session_id: z.string().min(1),
  description: z.string().nullish(),
  subagent_type: z.string().nullish(),
});

const Finished = z.object({
  sessionUpdate: z.literal('subagent_finished'),
  child_session_id: z.string().min(1),
  status: z.string(),
  output: z.string().nullish(),
  will_wake: z.boolean().optional(),
});

export const VendorUpdate = z.object({
  method: z.literal(vendorMethod),
  params: z.object({
    sessionId: z.string(),
    update: z.discriminatedUnion('sessionUpdate', [Spawned, Finished]),
  }),
});

export const SpawnSignature = z.object({
  method: z.literal(sessionUpdateMethod),
  params: z.object({ update: z.object({ _meta: ToolName }) }),
});

export const VendorSignature = z.object({
  method: z.literal(vendorMethod),
  params: z.object({
    update: z.object({
      sessionUpdate: z.enum(['subagent_spawned', 'subagent_finished']),
    }),
  }),
});

export type Tool = z.infer<typeof SpawnTool>['params']['update'];

export type ToolBody = z.infer<typeof ToolUpdate>['params']['update'];

export type Spawn = z.infer<typeof Spawned>;

export type Ending = z.infer<typeof Finished>;

type Update = SessionNotification['update'];

export type OpenCall = {
  parentId: string;
  toolCallId?: string;
  childId?: string;
  prompt?: string;
  description?: string;
  title?: string;
  role?: string;
  prompted: boolean;
  resulted: boolean;
  ended: boolean;
  started: boolean;
};

export const nonEmpty = (
  text: string | null | undefined,
): string | undefined => (text?.trim() ? text : undefined);

export const roleOf = (type: string | null | undefined): string | undefined => {
  if (type === 'explore') return 'Explore';

  if (type === 'plan') return 'Plan';

  return undefined;
};

// A child that will wake is still running, so its finish status does not end it.
export const stopReasonOf = (
  status: string,
  willWake: boolean | undefined,
): string | undefined => {
  if (willWake) return;

  if (status === 'completed') return 'end_turn';

  if (status === 'cancelled' || status === 'canceled') return 'cancelled';

  if (status === 'failed' || status === 'error') return 'error';

  return undefined;
};

export const freshCall = (
  parentId: string,
  fields: Partial<OpenCall> = {},
): OpenCall => ({
  parentId,
  prompted: false,
  resulted: false,
  ended: false,
  started: false,
  ...fields,
});

const notification = (sessionId: string, update: Update): AnyMessage => ({
  jsonrpc: '2.0',
  method: sessionUpdateMethod,
  params: { sessionId, update },
});

export const posted = (
  sessionId: string,
  updates: readonly Update[],
): AnyMessage[] => updates.map((update) => notification(sessionId, update));

const titleOf = (call: OpenCall): string | undefined =>
  nonEmpty(call.description) ??
  (call.title !== undefined && call.title !== 'spawn_subagent'
    ? call.title
    : undefined);

export const promptUpdate = (call: OpenCall): Update | undefined => {
  const text = nonEmpty(call.prompt);
  const childId = call.childId;

  if (!text || !childId) return undefined;

  return {
    sessionUpdate: 'session_message',
    messageId: `${childId}:task`,
    senderSessionId: call.parentId,
    recipientSessionId: childId,
    content: [{ type: 'text', text }],
  };
};

export const runningUpdate = (call: OpenCall): Update => {
  const title = titleOf(call);

  const update = {
    sessionUpdate: 'subagent_update' as const,
    sessionId: call.childId ?? '',
    state: { state: 'running' as const },
  };

  if (title && call.role) return { ...update, title, description: call.role };

  if (title) return { ...update, title };

  if (call.role) return { ...update, description: call.role };

  return update;
};

export const resultUpdate = (call: OpenCall, text: string): Update => ({
  sessionUpdate: 'session_message',
  messageId: `${call.childId}:result`,
  senderSessionId: call.childId ?? '',
  recipientSessionId: call.parentId,
  content: [{ type: 'text', text }],
});

export const idleUpdate = (call: OpenCall, stopReason: string): Update => {
  const state: StateUpdate = { state: 'idle', stopReason };

  return {
    sessionUpdate: 'subagent_update',
    sessionId: call.childId ?? '',
    state,
  };
};
