import { asyncTaskEnded, type AsyncTaskUpdate } from '../../agents';

export type CommandEnding = 'exited' | 'stopped';

type Command = { toolCallId?: string; canStop: boolean };

// The async tasks an Agent reports running a command, by the Tool call that started each. Such a task, not a terminal exit, says when its command ends.
export class AsyncTaskCommands {
  private readonly running = new Map<string, Command>();
  // How each command whose task has ended did so, by Tool call.
  private readonly endings = new Map<string, CommandEnding>();
  public constructor(
    private readonly changed: (toolCallId: string) => void,
    private readonly ended: (toolCallId: string) => void,
  ) {}
  public observe(update: AsyncTaskUpdate): void {
    const command = this.merged(update);

    if (
      update.sessionUpdate === 'async_task_state_update' &&
      asyncTaskEnded(update.state)
    )
      return this.end(update.asyncTaskId, command, update.state);

    this.running.set(update.asyncTaskId, command);

    if (command.toolCallId) this.changed(command.toolCallId);
  }
  private merged(update: AsyncTaskUpdate): Command {
    const known = this.running.get(update.asyncTaskId);

    return {
      toolCallId: update.toolCallId ?? known?.toolCallId,
      canStop:
        update.sessionUpdate === 'async_task_spawned'
          ? update.canStop === true
          : known?.canStop === true,
    };
  }
  private end(taskId: string, command: Command, state: string): void {
    this.running.delete(taskId);

    if (!command.toolCallId) return;
    this.endings.set(
      command.toolCallId,
      state === 'stopped' ? 'stopped' : 'exited',
    );
    this.ended(command.toolCallId);
  }
  public runningFor(
    toolCallId: string,
  ): { taskId: string; canStop: boolean } | undefined {
    for (const [taskId, command] of this.running) {
      if (command.toolCallId === toolCallId)
        return { taskId, canStop: command.canStop };
    }

    return undefined;
  }
  public endingOf(toolCallId: string): CommandEnding | undefined {
    return this.endings.get(toolCallId);
  }
}
