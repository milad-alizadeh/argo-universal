import type { ReadBaseBranch } from '../../sessions';

/*
 * Where core asks Plugins for a Session's base branch. Sessions start before the Plugin runtime, so the runtime's reader
 * attaches later; until it does, after it detaches, and when it fails, no Plugin names one and the Project's main branch
 * stands.
 */
const noBranch = (): null => null;

export class BaseBranchPort {
  // A reader that fails names no branch, so a Plugin's failure never fails a Changes read.
  public readonly read: ReadBaseBranch = async (session) =>
    (await this.reader?.(session).catch(noBranch)) ?? null;

  private reader: ReadBaseBranch | null = null;

  public attach(reader: ReadBaseBranch): void {
    this.reader = reader;
  }

  public detach(): void {
    this.reader = null;
  }
}
