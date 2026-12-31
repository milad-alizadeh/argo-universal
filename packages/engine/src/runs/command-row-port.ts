import type { CommandRun } from '../feed';

/*
 * Where Runs writes the Feed row of a command a person pressed Play on. Runs starts before
 * Sessions, so the writer attaches later; until it does, a command still runs in the Terminal and
 * only its row is missing.
 */
export class CommandRowPort {
  private writer?: (sessionId: string, run: CommandRun) => void;

  public attach(writer: (sessionId: string, run: CommandRun) => void): void {
    this.writer = writer;
  }

  public write = (sessionId: string, run: CommandRun): void => {
    this.writer?.(sessionId, run);
  };
}
