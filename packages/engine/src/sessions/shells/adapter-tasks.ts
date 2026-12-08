import { asyncTaskEnded, type AsyncTaskUpdate } from '../../agents';

type Task = { id: string; toolCallId?: string; canStop: boolean };

type Ending = 'exited' | 'stopped';

// The background tasks an Agent reports running, by the Tool call that started each. Such a task, not a terminal exit, says when its command ends.
export class AdapterTasks {
  private readonly running = new Map<string, Task>();
  public constructor(
    private readonly changed: (toolCallId: string) => void,
    private readonly ended: (toolCallId: string, status: Ending) => void,
  ) {}
  public observe(update: AsyncTaskUpdate): void {
    const task = this.read(update);

    if (!task.toolCallId) return;

    if (
      update.sessionUpdate === 'async_task_state_update' &&
      asyncTaskEnded(update.state)
    )
      return this.end(task.id, task.toolCallId, update.state);

    this.changed(task.toolCallId);
  }
  private read(update: AsyncTaskUpdate): Task {
    const id = update.asyncTaskId;
    const known = this.running.get(id) ?? { id, canStop: false };

    const task = {
      ...known,
      toolCallId: update.toolCallId ?? known.toolCallId,
      canStop:
        update.sessionUpdate === 'async_task_spawned'
          ? update.canStop === true
          : known.canStop,
    };

    this.running.set(id, task);

    return task;
  }
  private end(id: string, toolCallId: string, state: string): void {
    this.running.delete(id);
    this.ended(toolCallId, state === 'stopped' ? 'stopped' : 'exited');
  }
  public of(toolCallId: string): Task | undefined {
    return [...this.running.values()].find(
      (task) => task.toolCallId === toolCallId,
    );
  }
}
