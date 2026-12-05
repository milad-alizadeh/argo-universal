import { EventEmitter, on } from 'node:events';
import { unwatchFile, watchFile } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { RunStatusResult } from '@repo/contracts';
import { runConfigurationsFile } from './run-configurations';
import type { RunCheckout } from './runs';

const configurationPollMs = 250;

const checkoutKey = ({ projectId, checkoutPath }: RunCheckout): string =>
  JSON.stringify([projectId, checkoutPath]);

function watchConfigurations(
  checkout: RunCheckout,
  changed: () => void,
): () => void {
  const path = join(checkout.checkoutPath, runConfigurationsFile);
  watchFile(
    path,
    { persistent: false, interval: configurationPollMs },
    changed,
  );

  return (): void => unwatchFile(path, changed);
}

// Every reader of a Checkout shares the file watch and the read for its current change.
type CheckoutWatch = {
  readers: number;
  stop: () => void;
  status?: Promise<RunStatusResult>;
};

async function readAvailable(
  watch: CheckoutWatch,
  pending: Promise<RunStatusResult>,
): Promise<RunStatusResult | undefined> {
  try {
    return await pending;
  } catch (error) {
    if (watch.status === pending) throw error;

    return undefined;
  }
}

async function* updatedStatuses(
  changes: ReturnType<typeof on>,
  {
    watch,
    read,
    signal,
  }: {
    watch: CheckoutWatch;
    read: () => Promise<RunStatusResult>;
    signal: AbortSignal;
  },
): AsyncGenerator<RunStatusResult> {
  let previous: RunStatusResult | undefined;

  do {
    signal.throwIfAborted();

    const pending = (watch.status ??= read());
    const status = await readAvailable(watch, pending);

    signal.throwIfAborted();

    // Another watcher can deliver the newer read while this one is still pending.
    if (
      watch.status !== pending ||
      !status ||
      isDeepStrictEqual(previous, status)
    )
      continue;
    previous = status;
    yield status;
  } while (!(await changes.next()).done);
}

export class RunUpdates {
  private readonly events = new EventEmitter().setMaxListeners(0);

  private readonly checkouts = new Map<string, CheckoutWatch>();

  public changed(checkout: RunCheckout): void {
    const key = checkoutKey(checkout);
    const watch = this.checkouts.get(key);

    if (watch) watch.status = undefined;
    this.events.emit(key);
  }

  public outputChanged(checkout: RunCheckout, name: string): void {
    this.events.emit(this.outputKey(checkout, name));
  }

  public listenToOutput(
    checkout: RunCheckout,
    name: string,
    changed: () => void,
  ): () => void {
    const key = this.outputKey(checkout, name);
    this.events.on(key, changed);

    return (): void => {
      this.events.off(key, changed);
    };
  }

  private outputKey(checkout: RunCheckout, name: string): string {
    return JSON.stringify([checkoutKey(checkout), name]);
  }

  public async *watch(
    checkout: RunCheckout,
    read: () => Promise<RunStatusResult>,
    signal: AbortSignal,
  ): AsyncGenerator<RunStatusResult> {
    if (signal.aborted) return;
    const key = checkoutKey(checkout);
    const changes = on(this.events, key, { signal });
    const watch = this.keepCheckout(key, checkout);

    try {
      yield* updatedStatuses(changes, { watch, read, signal });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      this.releaseCheckout(key, watch);
      await changes.return?.();
    }
  }

  private keepCheckout(key: string, checkout: RunCheckout): CheckoutWatch {
    const watch = this.checkouts.get(key) ?? {
      readers: 0,
      stop: watchConfigurations(checkout, () => this.changed(checkout)),
    };

    watch.readers += 1;
    this.checkouts.set(key, watch);

    return watch;
  }

  private releaseCheckout(key: string, watch: CheckoutWatch): void {
    watch.readers -= 1;

    if (watch.readers > 0) return;

    watch.stop();
    this.checkouts.delete(key);
  }
}
