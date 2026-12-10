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
 * `subagent_update` before the SDK sees it. Cursor sends none of the child's own work, and its completion
 * carries no result text. The task prompt is also posted on the child's session id: a `session_message`
 * is a Feed row only on the transcript that reports it (#3212).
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

/*
 * The prompt is the parent's first message to the child. The parent transcript only attaches it to the
 * Started row; the same message on the child's session id is that child's Feed row.
 */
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

const notification = (sessionId: string, update: Update): AnyMessage => ({
  jsonrpc: '2.0',
  method: sessionUpdateMethod,
  params: { sessionId, update },
});

const posted = (sessionId: string, updates: readonly Update[]): AnyMessage[] =>
  updates.map((update) => notification(sessionId, update));

const PromptRequest = z.object({
  id: z.union([z.string(), z.number()]),
  method: z.literal('session/prompt'),
  params: z.object({ sessionId: z.string() }),
});

const PromptResponse = z.object({
  id: z.union([z.string(), z.number()]),
  result: z.object({ stopReason: z.string() }).optional(),
});

type PromptId = z.infer<typeof PromptRequest>['id'];

type OpenTask = { parentId: string; ended: boolean };

// A Task that does not match what Cursor sends is reported, counted and dropped; every other message passes through.
export class CursorTaskSubagents {
  // This connection's Task tool calls that are Subagents, until their parent's Turn ends.
  private readonly tasks = new Map<string, OpenTask>();
  // The parent Session of each prompt in flight, by request id.
  private readonly prompts = new Map<PromptId, string>();
  public constructor(private readonly rejections: RejectionReporter) {}

  public sent(message: AnyMessage): void {
    const prompt = PromptRequest.safeParse(message);

    if (prompt.success)
      this.prompts.set(prompt.data.id, prompt.data.params.sessionId);
  }

  public received(message: AnyMessage): AnyMessage[] {
    if (TaskSignature.safeParse(message).success) return this.task(message);

    return this.status(message) ?? this.turnEnd(message) ?? [message];
  }

  private task(message: AnyMessage): AnyMessage[] {
    const parsed = TaskNotification.safeParse(message);

    if (!parsed.success) {
      this.rejections.report('Rejected Cursor task tool call', parsed.error);

      return [];
    }

    const { sessionId, update } = parsed.data.params;

    return this.translate(sessionId, update);
  }

  // Parent notifications first, so the child exists before its transcript copy arrives.
  private translate(parentId: string, task: Task): AnyMessage[] {
    const first = !this.tasks.has(task.toolCallId);
    const messages = first ? taskMessage(parentId, task) : [];

    this.tasks.set(task.toolCallId, { parentId, ended: false });

    return [
      ...posted(parentId, [
        ...(first ? [runningUpdate(task)] : []),
        ...messages,
        ...this.end(task.toolCallId, task.status),
      ]),
      ...posted(task.toolCallId, messages),
    ];
  }

  // undefined: the update is not for a known Task, so it passes through.
  private status(message: AnyMessage): AnyMessage[] | undefined {
    const parsed = StatusNotification.safeParse(message);

    if (
      !parsed.success ||
      !this.tasks.has(parsed.data.params.update.toolCallId)
    )
      return undefined;
    const { sessionId, update } = parsed.data.params;

    return this.end(update.toolCallId, update.status).map((translated) =>
      notification(sessionId, translated),
    );
  }

  private end(
    toolCallId: string,
    status: ToolStatus | null | undefined,
  ): Update[] {
    const task = this.tasks.get(toolCallId);
    const state = status ? endings[status] : undefined;

    if (!task || task.ended || !state) return [];
    task.ended = true;

    return [{ sessionUpdate: 'subagent_update', sessionId: toolCallId, state }];
  }

  // Cursor sends no ending for a Task its Turn cancels, so the Turn's end ends the Tasks still open, before its response.
  private turnEnd(message: AnyMessage): AnyMessage[] | undefined {
    const response = PromptResponse.safeParse(message);

    if (!response.success || 'method' in message) return undefined;
    const parentId = this.prompts.get(response.data.id);

    if (parentId === undefined) return undefined;
    this.prompts.delete(response.data.id);

    const stopReason = response.data.result?.stopReason ?? 'error';

    return [...this.endTurn(parentId, stopReason), message];
  }

  private endTurn(parentId: string, stopReason: string): AnyMessage[] {
    const ended: AnyMessage[] = [];

    for (const [toolCallId, task] of this.tasks) {
      if (task.parentId !== parentId) continue;
      this.tasks.delete(toolCallId);

      if (!task.ended)
        ended.push(
          notification(parentId, {
            sessionUpdate: 'subagent_update',
            sessionId: toolCallId,
            state: { state: 'idle', stopReason },
          }),
        );
    }

    return ended;
  }
}
