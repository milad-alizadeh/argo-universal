import type { PluginManifest } from '@repo/contracts/plugins';
import type { PluginDraws } from '../pages';
import { runtimeError } from '../protocol/runtime';
import type { ReplyCounts } from '../services/plugin-fetch-cache';
import {
  backgroundBudgetMs,
  backgroundFloorMs,
  watchFloorMs,
} from './query-intervals';
import type { QueryServices } from './query-types';

export type BackgroundEntry = {
  pluginId: string;
  declaration: NonNullable<
    PluginManifest['contributes']['background' | 'watch']
  >;
  activate: () => Promise<void>;
};

/*
 * Which entry the passes run: a Background pass runs a Loader that only reads, and a Watch (ADR-0055) runs the
 * function `argo.watch.define` gave its path, which may act. Both share one interval and budget machinery.
 */
export type PassKind = 'background pass' | 'watch';

// What each kind is called in an interval's log line, and the least interval it runs on.
export const passTerms: Record<PassKind, { name: string; floorMs: number }> = {
  'background pass': { name: 'background', floorMs: backgroundFloorMs },
  watch: { name: 'watch', floorMs: watchFloorMs },
};

export type BackgroundServices = Pick<
  QueryServices,
  'clock' | 'log' | 'during'
> & {
  kind: PassKind;
  draws: Pick<PluginDraws, 'load'>;
  // A removed Project's kept answers end with its passes.
  projectRemoved: (projectId: string) => void;
  // The replies the Plugin's calls were sent so far, so a Watch can say what its pass cost.
  replyCounts: (pluginId: string) => ReplyCounts | undefined;
};

/*
 * What the Plugin was sent while one Watch pass ran: paid replies, a 200 or a refusal, spent a rate limit, and free ones
 * were 304s; a call a closed limit refused never reached the service and is neither. Other calls
 * the Plugin made meanwhile, such as an open Slot's, are counted too, since the cache cannot tell whose a call was.
 */
const costOf = (
  before: ReplyCounts | undefined,
  after: ReplyCounts | undefined,
): string =>
  before && after
    ? `cost ${after.paid - before.paid} paid, ${after.free - before.free} free (304)`
    : 'cost unknown';

// `enter` holds the pass back while too many others are running, and answers with its release.
type PassServices = BackgroundServices & { enter: () => Promise<() => void> };

// One Project's pass (ADR-0050): on its interval the page's `load` runs alone, with no render and no tree.
export class BackgroundPass {
  private closed = false;
  private cancel: () => void = () => {};
  private finish: () => void = () => {};

  constructor(
    readonly entry: BackgroundEntry,
    readonly projectId: string,
    private readonly services: PassServices,
  ) {}

  /*
   * The pass is work in flight from its tick until its next tick is scheduled, so a test's `settled()` waits for it
   * rather than read the clock while a pass that started on an earlier tick still runs.
   */
  start(): void {
    void this.services.during(() => this.run());
  }

  close(): void {
    this.closed = true;
    this.cancel();
    this.finish();
  }

  private async run(): Promise<void> {
    const gate = await this.services.enter();
    let left = false;

    // An overrunning pass leaves the shared gate at its budget, and once more when it ends, so it never leaves twice.
    const leave = (): void => {
      if (left) return;
      left = true;
      gate();
    };

    try {
      await this.activateAndPass(leave);
    } catch (cause) {
      this.line(`failed: ${runtimeError(cause)}`);
    } finally {
      leave();
    }

    this.schedule();
  }

  // Closing while the pass waited its turn at the gate, or while the Plugin started, ends it here.
  private async activateAndPass(leave: () => void): Promise<void> {
    if (this.closed) return;
    await this.entry.activate();

    if (this.closed) return;
    await this.pass(leave);
  }

  private schedule(): void {
    if (this.closed) return;
    this.cancel = this.services.clock.schedule(
      () => this.start(),
      this.entry.declaration.interval,
    );
  }

  /*
   * The load has no limit of its own, so it ends when the Plugin's code does or its worker ends, and this Project's
   * next pass waits for that. At the budget the pass says so and leaves the gate, so other Plugins' and Projects'
   * passes run; each interval after, it says it is still running. Nothing here ends the worker.
   */
  private async pass(leave: () => void): Promise<void> {
    const closed = Promise.withResolvers<string>();
    let cancel: (() => void) | undefined;

    const remind = (afterMs: number, message: string): void => {
      cancel = this.services.clock.schedule((): void => {
        this.line(message);
        leave();
        remind(this.entry.declaration.interval, 'still running');
      }, afterMs);
    };

    remind(backgroundBudgetMs, `reached ${backgroundBudgetMs} ms`);

    this.finish = (): void => {
      closed.resolve('closed');
    };

    try {
      await this.costed(() => Promise.race([this.load(), closed.promise]));
    } finally {
      cancel?.();
      this.finish = (): void => {};
    }
  }

  // The pass's end, and for a Watch that ran to its end, what it cost in replies.
  private async costed(run: () => Promise<string>): Promise<void> {
    const counts = (): ReplyCounts | undefined =>
      this.services.replyCounts(this.entry.pluginId);

    const before = counts();
    const ended = await run();

    this.line(ended);

    if (this.services.kind === 'watch' && ended !== 'closed')
      this.services.log(
        `Plugin ${this.entry.pluginId}: watch ${costOf(before, counts())} (Project ${this.projectId})`,
      );
  }

  private async load(): Promise<string> {
    const { pluginId, declaration } = this.entry;

    const loaded = await this.services.draws.load(
      pluginId,
      {
        path: declaration.path,
        projectId: this.projectId,
        ...(this.services.kind === 'watch' && { watch: true }),
      },
      null,
    );

    return loaded.ok ? 'completed' : `failed: ${loaded.error}`;
  }

  private line(message: string): void {
    this.services.log(
      `Plugin ${this.entry.pluginId}: ${this.services.kind} ${message} (Project ${this.projectId})`,
      message === 'completed' || message === 'closed' ? 'trace' : undefined,
    );
  }
}
