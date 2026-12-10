import type {
  AnyMessage,
  SessionNotification,
} from '@agentclientprotocol/sdk/unstable';
import {
  type Ending,
  type OpenCall,
  type Spawn,
  type Tool,
  type ToolBody,
  freshCall,
  idleUpdate,
  nonEmpty,
  posted,
  promptUpdate,
  resultUpdate,
  roleOf,
  runningUpdate,
  SpawnSignature,
  SpawnTool,
  stopReasonOf,
  ToolUpdate,
  VendorSignature,
  VendorUpdate,
} from './grok-spawn-wire';
import type { RejectionReporter } from './schema-reader';

/*
 * ADR-0016's recorded exception: grok-build 1.0.110 reports a subagent as a `spawn_subagent` tool call.
 * The child session id and the result text arrive on `_x.ai/session/update`, and Grok streams none of the
 * child's own work. Argo reads that pair as the standard `subagent_update` before the SDK sees it, and posts
 * the prompt and the result on the child's session id, because a `session_message` is a Feed row only for
 * the Session that update names (#3212). Delete this once Grok sends a subagent update and the child's transcript.
 */

type Update = SessionNotification['update'];

const present = (update: Update | undefined): update is Update =>
  update !== undefined;

// A spawn that does not match what Grok sends is reported, counted and dropped; every other message passes through.
export class GrokSpawnSubagents {
  // Spawn tool calls waiting for the child session id Grok reports separately.
  private readonly pending: OpenCall[] = [];
  private readonly calls = new Map<string, OpenCall>();
  private readonly children = new Map<string, OpenCall>();
  public constructor(private readonly rejections: RejectionReporter) {}

  public received(message: AnyMessage): AnyMessage[] {
    if (SpawnSignature.safeParse(message).success) return this.tool(message);

    if (VendorSignature.safeParse(message).success) return this.vendor(message);

    return this.knownUpdate(message) ?? [message];
  }

  private tool(message: AnyMessage): AnyMessage[] {
    const parsed = SpawnTool.safeParse(message);

    if (!parsed.success) {
      this.rejections.report('Rejected Grok spawn tool call', parsed.error);

      return [];
    }

    const { sessionId, update } = parsed.data.params;

    return this.fromTool(this.remember(sessionId, update), update);
  }

  private vendor(message: AnyMessage): AnyMessage[] {
    const parsed = VendorUpdate.safeParse(message);

    if (!parsed.success) {
      this.rejections.report('Rejected Grok subagent update', parsed.error);

      return [];
    }

    const { sessionId, update } = parsed.data.params;

    return update.sessionUpdate === 'subagent_spawned'
      ? this.spawned(sessionId, update)
      : this.finished(sessionId, update);
  }

  // undefined: the update is not for a known spawn, so it passes through.
  private knownUpdate(message: AnyMessage): AnyMessage[] | undefined {
    const parsed = ToolUpdate.safeParse(message);

    const call =
      parsed.success && this.calls.get(parsed.data.params.update.toolCallId);

    if (!parsed.success || !call) return undefined;

    return this.fromTool(call, parsed.data.params.update);
  }

  private remember(parentId: string, update: Tool): OpenCall {
    const existing = this.calls.get(update.toolCallId);
    const call = existing ?? this.opened(parentId, update.toolCallId);

    this.note(call, update);

    return call;
  }

  private opened(parentId: string, toolCallId: string): OpenCall {
    const call = freshCall(parentId, { toolCallId });

    this.calls.set(toolCallId, call);
    this.pending.push(call);

    return call;
  }

  private note(call: OpenCall, update: Tool): void {
    const prompt = nonEmpty(update.rawInput?.prompt);
    const description = nonEmpty(update.rawInput?.description);
    const title = nonEmpty(update.title);

    if (prompt) call.prompt = prompt;

    if (description) call.description = description;

    if (title) call.title = title;
  }

  private fromTool(call: OpenCall, update: Tool | ToolBody): AnyMessage[] {
    const output = update.rawOutput;

    return [
      ...this.attach(call, output?.subagent_id, output?.subagent_type),
      ...this.finish(call, {
        status: update.status ?? '',
        output: output?.output,
        willWake: false,
      }),
    ];
  }

  private spawned(parentId: string, spawn: Spawn): AnyMessage[] {
    const call =
      this.claim(parentId, spawn.description) ??
      this.unlinked(parentId, spawn.description);

    return this.attach(call, spawn.child_session_id, spawn.subagent_type);
  }

  private finished(parentId: string, ending: Ending): AnyMessage[] {
    const call =
      this.children.get(ending.child_session_id) ??
      this.claim(parentId) ??
      this.unlinked(parentId);

    return [
      ...this.attach(call, ending.child_session_id),
      ...this.finish(call, {
        status: ending.status,
        output: ending.output,
        willWake: ending.will_wake,
      }),
    ];
  }

  private claim(
    parentId: string,
    description?: string | null,
  ): OpenCall | undefined {
    const open = (call: OpenCall): boolean =>
      call.parentId === parentId && call.childId === undefined;

    const named = nonEmpty(description);

    const exact = this.pending.findIndex(
      (call) => open(call) && named !== undefined && call.description === named,
    );

    if (exact >= 0) return this.pending.splice(exact, 1)[0];

    const only = this.pending.filter(open);

    if (only.length !== 1) return undefined;
    const match = only[0];

    if (!match) return undefined;

    return this.pending.splice(this.pending.indexOf(match), 1)[0];
  }

  private unlinked(parentId: string, description?: string | null): OpenCall {
    return freshCall(parentId, { description: nonEmpty(description) });
  }

  // Parent notifications first, so the child exists before its Feed row arrives.
  private attach(
    call: OpenCall,
    childId?: string | null,
    type?: string | null,
  ): AnyMessage[] {
    const id = nonEmpty(childId);

    if (!id) return [];
    const linked = this.linked(call, id);

    if (!linked) return [];

    if (!linked.role) linked.role = roleOf(type);

    return this.started(linked, id);
  }

  private started(call: OpenCall, childId: string): AnyMessage[] {
    const prompt = call.prompted ? undefined : promptUpdate(call);
    const running = call.started ? undefined : runningUpdate(call);

    if (prompt) call.prompted = true;
    call.started = true;

    const parent = [running, prompt].filter(present);

    return [
      ...posted(call.parentId, parent),
      ...posted(childId, prompt ? [prompt] : []),
    ];
  }

  private linked(call: OpenCall, childId: string): OpenCall | undefined {
    const existing = this.children.get(childId);

    if (existing && existing !== call) {
      this.give(existing, call);

      return existing;
    }

    if (call.childId && call.childId !== childId) return undefined;
    call.childId = childId;
    this.children.set(childId, call);
    this.takePending(call);

    return call;
  }

  private give(existing: OpenCall, call: OpenCall): void {
    if (!existing.prompt && call.prompt) existing.prompt = call.prompt;

    if (!existing.description && call.description)
      existing.description = call.description;
    this.takePending(call);

    if (call.toolCallId) this.calls.set(call.toolCallId, existing);
  }

  private takePending(call: OpenCall): void {
    const index = this.pending.indexOf(call);

    if (index >= 0) this.pending.splice(index, 1);
  }

  private finish(
    call: OpenCall,
    outcome: {
      status: string;
      output?: string | null;
      willWake?: boolean;
    },
  ): AnyMessage[] {
    if (call.ended || !call.childId) return [];
    const reason = stopReasonOf(outcome.status, outcome.willWake);
    const text = nonEmpty(outcome.output);

    if (!reason && !text) return [];

    const result =
      !call.resulted && text ? resultUpdate(call, text) : undefined;

    if (result) call.resulted = true;
    const end = reason ? idleUpdate(call, reason) : undefined;

    if (reason) call.ended = true;

    const parent = [result, end].filter(present);

    return [
      ...posted(call.parentId, parent),
      ...posted(call.childId, result ? [result] : []),
    ];
  }
}
