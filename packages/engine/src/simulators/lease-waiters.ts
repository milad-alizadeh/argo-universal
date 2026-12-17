import type { Crowded } from './simulator-pool-plan';
import { fullMessage, type PoolSettings } from './simulator-pool-settings';
import type { LeaseWait } from './simulator-ports';

// A lease waiting for a device looks again this often, since a Simulator elsewhere may have been shut down.
const recheckMs = 5000;

// The leases waiting for a free device; each wakes when one ends, or after its own wait.
export class LeaseWaiters {
  private readonly wakers = new Set<() => void>();

  public wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        this.wakers.delete(done);
        resolve();
      };

      const timer = setTimeout(done, ms);

      this.wakers.add(done);
    });
  }

  public wake(): void {
    for (const wake of this.wakers) wake();
  }
}

// One go at leasing: the device, or what is in use when the Mac is at its cap.
export type LeaseAttempt = { udid: string } | Crowded;

interface Waiting {
  attempt: () => Promise<LeaseAttempt>;
  // Refuses the wait while the Server is closing, since no lease will end after that.
  refuseWhenClosing: () => void;
  waiters: LeaseWaiters;
  settings: Pick<PoolSettings, 'leaseWaitMs' | 'maxLeased' | 'activeMs'>;
  // Told what holds the lease up each time it has to wait.
  onWait?: (wait: LeaseWait) => void;
}

/*
 * Leases, waiting for a device while the Mac is at its cap: it looks again every `recheckMs`, since a Simulator this Server does
 * not own may be shut down, and is refused with the reason once `leaseWaitMs` is up.
 */
export async function untilLent({
  attempt,
  refuseWhenClosing,
  waiters,
  settings,
  onWait,
}: Waiting): Promise<string> {
  const giveUp = Date.now() + settings.leaseWaitMs;

  for (;;) {
    refuseWhenClosing();

    const tried = await attempt();

    if ('udid' in tried) return tried.udid;

    refuseWhenClosing();

    const left = giveUp - Date.now();

    if (left <= 0) throw new Error(fullMessage(tried, settings));

    onWait?.({ held: tried.held, cap: settings.maxLeased, refusedAt: giveUp });
    await waiters.wait(Math.min(left, recheckMs));
  }
}
