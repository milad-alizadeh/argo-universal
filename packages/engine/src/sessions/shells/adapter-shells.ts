import { z } from 'zod';
import type { AcpSessionDestination, AsyncTaskUpdate } from '../../agents';
import { AdapterShell } from './adapter-shell';
import { AsyncTaskCommands } from './async-task-commands';
import type { ShellCaptureInput } from './shell-capture';

type Notification = Parameters<AcpSessionDestination['update']>[0];

const Ended = z.object({ exit_code: z.int().nullable() });

// claude-agent-acp's Tool result for a command it put in the background.
const taskFile =
  /^Command running in background with ID: \S+\. Output is being written to: (\S+\.output)\./;

// Claude Code's line, after a foreground command's output, when the command outran its timeout and kept running in the background.
const movedTaskFile =
  /^Command did not complete within its \d+s timeout and was moved to the background \(ID: \S+\)\. Output is being written to: (\S+\.output)\./m;

const Output = z.object({ data: z.string() });

// A command outlives its Tool call when the Agent put it in the background, or when Claude Code moved it there: only that is a Shell.
const Command = z.object({
  command: z.string(),
  description: z.string().trim().min(1).nullable().catch(null),
  run_in_background: z.boolean().catch(false),
});

// What an Agent that runs its own terminals says about one in a Tool call: the command, where its output goes, and its end.
const ToolUpdate = z.object({
  sessionUpdate: z.enum(['tool_call', 'tool_call_update']),
  toolCallId: z.string(),
  status: z.string().nullish(),
  rawInput: Command.nullable().catch(null),
  _meta: z
    .looseObject({
      terminal_output_delta: Output.nullable().catch(null),
      terminal_exit: Ended.nullable().catch(null),
    })
    .nullable()
    .catch(null),
});

type Command = z.infer<typeof Command>;

type Update = z.infer<typeof ToolUpdate>;

const outputOf = ({ _meta }: Update): string | undefined =>
  _meta?.terminal_output_delta?.data;

const taskFileIn = (output = ''): string | undefined =>
  taskFile.exec(output)?.[1];

const movedTaskFileIn = (output = ''): string | undefined =>
  movedTaskFile.exec(output)?.[1];

const settled = ({ status }: Update): boolean =>
  status === 'completed' || status === 'failed';

const reportsEnd = ({ _meta }: Update): boolean =>
  Boolean(_meta?.terminal_exit);

type Input = Omit<
  ShellCaptureInput,
  'id' | 'request' | 'command' | 'description' | 'cwd' | 'path'
> & {
  outputPath: (id: string) => string;
  // The Session's Checkout, known only once the Session is configured: claude-agent-acp names no cwd for its terminals.
  cwd: () => string;
};

// Asks the Agent to stop one of its async tasks.
export type StopTask = (taskId: string) => Promise<void>;

// Shells of an Agent that runs its own terminals and reports them in Tool call metadata, as claude-agent-acp does. It owns no process, so a Shell here is stopped only through the Agent's async task.
export class AdapterShells {
  private readonly shells = new Map<string, AdapterShell>();
  // Foreground commands still in their Tool call, which Claude Code may yet move to the background.
  private readonly foreground = new Map<string, Command>();
  private readonly tasks = new AsyncTaskCommands(
    (id) => this.shells.get(id)?.report(),
    (id) => this.endWithTask(id),
  );
  private stopTask?: StopTask;
  public constructor(private readonly input: Input) {}
  public configure(stopTask: StopTask | undefined): void {
    this.stopTask = stopTask;
  }
  public observeTask(update: AsyncTaskUpdate): void {
    this.tasks.observe(update);
  }
  public canStop(id: string): boolean {
    return Boolean(
      this.stopTask &&
      this.shells.get(id)?.running &&
      this.tasks.runningFor(id)?.canStop,
    );
  }
  public async stop(id: string): Promise<void> {
    const task = this.tasks.runningFor(id);

    if (task) await this.stopTask?.(task.taskId);
  }
  /*
   * A task's end is read off the connection ahead of Tool updates sent before it, so those are let
   * through first: the Shell then exists and follows its output.
   */
  private endWithTask(id: string): void {
    setImmediate(() => this.endShell(id));
  }
  private endShell(id: string): void {
    void this.shells
      .get(id)
      ?.end(this.tasks.endingOf(id))
      .catch(this.input.failed);
  }
  // Whether the notification was only this Shell's end, which nothing else needs: it can come long after its Turn settled.
  public observe({ update }: Notification): boolean {
    const read = ToolUpdate.safeParse(update);

    return read.success && this.apply(read.data);
  }
  private apply(update: Update): boolean {
    this.start(update);
    this.follow(update);
    this.settle(update);

    return this.end(update);
  }
  private start({ toolCallId: id, rawInput }: Update): void {
    if (rawInput && !this.shells.has(id)) this.take(id, rawInput);
  }
  private take(id: string, command: Command): void {
    if (command.run_in_background) this.open(id, command);
    else this.foreground.set(id, command);
  }
  private open(id: string, { command, description }: Command): AdapterShell {
    const shell = new AdapterShell({
      ...this.input,
      id,
      cwd: this.input.cwd(),
      command,
      description,
      path: this.input.outputPath(id),
      request: { sessionId: '', command },
    });

    this.shells.set(id, shell);

    return shell;
  }
  private follow(update: Update): void {
    const output = outputOf(update);
    const path = taskFileIn(output);

    if (path) this.shells.get(update.toolCallId)?.follow(path);
    else this.followMoved(update.toolCallId, movedTaskFileIn(output));
  }
  private followMoved(id: string, path: string | undefined): void {
    const command = this.foreground.get(id);

    if (path && command) this.move(id, command, path);
  }
  private move(id: string, command: Command, path: string): void {
    this.foreground.delete(id);
    this.open(id, command).follow(path);
  }
  private settle(update: Update): void {
    if (settled(update)) this.foreground.delete(update.toolCallId);
  }
  private end(update: Update): boolean {
    const shell = this.shells.get(update.toolCallId);

    if (!shell || !reportsEnd(update)) return false;

    // An exit reported while the command's task runs is only its launch.
    if (!this.tasks.runningFor(update.toolCallId))
      this.endShell(update.toolCallId);

    return !update.status;
  }
  // The Session closed: whatever still runs is recorded with the status.
  public async close(status: 'lost' | 'stopped'): Promise<void> {
    const shells = [...this.shells.values()];
    await Promise.all(shells.map((shell) => shell.close(status)));
  }
}
