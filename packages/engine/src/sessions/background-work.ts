import type { AcpSessionDestination, AsyncTaskUpdate } from '../agents';

// A task in one of these states has not ended; any other state the Agent reports ends it.
const ongoingStates = new Set(['pending', 'running', 'paused']);

// The task type claude-agent-acp gives a Turn Claude Code starts without a prompt.
const turnTaskType = 'turn';

/*
 * Claude Code reports a background task's end and only then starts the Turn that tells the model
 * about it; ACP carries nothing in between. So the Session stays working this long after its last
 * task ends, and a Turn that starts, prompted or not, ends the wait. A Turn Claude Code started
 * itself ends as a prompted Turn does, with no wait.
 */
export const backgroundGraceMs = 2000;

type Spawned = Extract<
  AsyncTaskUpdate,
  { sessionUpdate: 'async_task_spawned' }
>;

/*
 * The work an Agent reports through async task updates (ADR-0016's fourth exception): Background
 * Tasks, Workflows, monitors, and the Turns Claude Code starts without a prompt. Each either is the
 * Agent working or starts it again when it ends, so a Session with any is not idle. A new or failed
 * connection cannot report work an earlier one started, so attaching or failing forgets it.
 */
export class BackgroundWork {
  // Each running task's type, by its id.
  private readonly running = new Map<string, string>();
  private grace: ReturnType<typeof setTimeout> | undefined;
  private reported = false;
  public constructor(private readonly changed: (working: boolean) => void) {}
  public attach(destination: AcpSessionDestination): AcpSessionDestination {
    this.forget();

    return {
      ...destination,
      asyncTask: (update): void => {
        this.observe(update);
        destination.asyncTask?.(update);
      },
      failed: (cause): void => {
        this.forget();
        destination.failed(cause);
      },
    };
  }
  public turnStarted(): void {
    this.endGrace();
    this.report();
  }
  public close(): void {
    this.endGrace();
  }
  private observe(update: AsyncTaskUpdate): void {
    if (update.sessionUpdate === 'async_task_spawned') this.spawned(update);
    else if (
      update.sessionUpdate === 'async_task_state_update' &&
      !ongoingStates.has(update.state)
    )
      this.ended(update.asyncTaskId);
  }
  private spawned({ asyncTaskId, taskType }: Spawned): void {
    this.endGrace();
    this.running.set(asyncTaskId, taskType);
    this.report();
  }
  private ended(id: string): void {
    const taskType = this.running.get(id);

    if (taskType === undefined) return;
    this.running.delete(id);

    if (this.running.size === 0 && taskType !== turnTaskType) this.startGrace();
    this.report();
  }
  private startGrace(): void {
    this.grace = setTimeout((): void => {
      this.grace = undefined;
      this.report();
    }, backgroundGraceMs);
  }
  private endGrace(): void {
    clearTimeout(this.grace);
    this.grace = undefined;
  }
  private forget(): void {
    this.endGrace();
    this.running.clear();
    this.report();
  }
  // Tells the Session only when whether its Agent works in the background changes.
  private report(): void {
    const working = this.running.size > 0 || this.grace !== undefined;

    if (working === this.reported) return;
    this.reported = working;
    this.changed(working);
  }
}
