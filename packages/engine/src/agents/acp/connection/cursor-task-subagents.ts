import type {
  AnyMessage,
  SessionNotification,
  StateUpdate,
} from '@agentclientprotocol/sdk/unstable';
import { z } from 'zod';
import type { RejectionReporter } from './schema-reader';

/*
 * ADR-0016's recorded exception: cursor-agent 2026.12.04 ignores the `subagents` client capability for its
 * Task tool. It reports a subagent only as a `task` tool call, so Argo reads that call as the standard
 * `subagent_update` before the SDK sees it. Cursor sends none of the child's own work.
 * Delete this once Cursor sends a subagent update for its Task tool.
 */
const sessionUpdateMethod = 'session/update';

const ToolStatus = z.enum(['pending', 'in_progress', 'completed', 'failed']);

const TaskCall = z.object({
  sessionUpdate: z.enum(['tool_call', 'tool_call_update']),
  toolCallId: z.string().min(1),
  title: z.string().nullish(),
  status: ToolStatus.nullish(),
  rawInput: z.object({
    _toolName: z.literal('task'),
    prompt: z.string().nullish(),
    description: z.string().nullish(),
  }),
});

const StatusUpdate = z.object({
  sessionUpdate: z.literal('tool_call_update'),
  toolCallId: z.string(),
  status: ToolStatus.nullish(),
});

const Method = z.literal(sessionUpdateMethod);

const TaskSignature = z.object({
  method: Method,
  params: z.object({
    update: z.object({
      sessionUpdate: z.enum(['tool_call', 'tool_call_update']),
      rawInput: z.object({ _toolName: z.literal('task') }),
    }),
  }),
});

const TaskNotification = z.object({
  method: Method,
  params: z.object({ sessionId: z.string(), update: TaskCall }),
});

const StatusNotification = z.object({
  method: Method,
  params: z.object({ sessionId: z.string(), update: StatusUpdate }),
});

type Update = SessionNotification['update'];

type Task = z.infer<typeof TaskCall>;

type ToolStatus = z.infer<typeof ToolStatus>;

const endings: Partial<Record<ToolStatus, StateUpdate>> = {
  completed: { state: 'idle', stopReason: 'end_turn' },
  failed: { state: 'idle', stopReason: 'error' },
};

const nonEmpty = (text: string | null | undefined): string | undefined =>
  text?.trim() ? text : undefined;

// The tool call's id names the child: Cursor gives it no Agent session id until the Task has ended.
const runningUpdate = (task: Task): Update => ({
  sessionUpdate: 'subagent_update',
  sessionId: task.toolCallId,
  title: nonEmpty(task.rawInput.description) ?? nonEmpty(task.title),
  state: { state: 'running' },
});

// The prompt is the parent's first message to the child, which Argo folds into the child's Started row.
const taskMessage = (parentId: string, task: Task): Update[] => {
  const text = nonEmpty(task.rawInput.prompt);

  if (text === undefined) return [];

  return [
    {
      sessionUpdate: 'session_message',
      messageId: `${task.toolCallId}:task`,
      senderSessionId: parentId,
      recipientSessionId: task.toolCallId,
      content: [{ type: 'text', text }],
    },
  ];
};

const endUpdate = (
  childId: string,
  status: ToolStatus | null | undefined,
): Update[] => {
  const state = status ? endings[status] : undefined;

  return state
    ? [{ sessionUpdate: 'subagent_update', sessionId: childId, state }]
    : [];
};

const notification = (sessionId: string, update: Update): AnyMessage => ({
  jsonrpc: '2.0',
  method: sessionUpdateMethod,
  params: { sessionId, update },
});

type CursorTaskTranslator = (message: AnyMessage) => AnyMessage[];

// A Task that does not match what Cursor sends is reported, counted and dropped; every other message passes through.
export const createCursorTaskTranslator = (
  rejections: RejectionReporter,
): CursorTaskTranslator => {
  // The Task tool calls of this connection that are already Subagents.
  const tasks = new Set<string>();

  const translateTask = (message: AnyMessage): AnyMessage[] => {
    const parsed = TaskNotification.safeParse(message);

    if (!parsed.success) {
      rejections.report('Rejected Cursor task tool call', parsed.error);

      return [];
    }

    const { sessionId, update } = parsed.data.params;

    const started = tasks.has(update.toolCallId)
      ? []
      : [runningUpdate(update), ...taskMessage(sessionId, update)];

    tasks.add(update.toolCallId);

    return [...started, ...endUpdate(update.toolCallId, update.status)].map(
      (translated) => notification(sessionId, translated),
    );
  };

  const translateStatus = (message: AnyMessage): AnyMessage[] | undefined => {
    const parsed = StatusNotification.safeParse(message);

    if (!parsed.success || !tasks.has(parsed.data.params.update.toolCallId))
      return undefined;
    const { sessionId, update } = parsed.data.params;

    return endUpdate(update.toolCallId, update.status).map((translated) =>
      notification(sessionId, translated),
    );
  };

  return (message) => {
    if (TaskSignature.safeParse(message).success) return translateTask(message);

    return translateStatus(message) ?? [message];
  };
};
