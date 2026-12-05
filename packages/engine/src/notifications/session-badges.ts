import type { SessionList } from '../sessions/list/session-list';
import type { PushDelivery } from './push-delivery';
import type { PushRegistrations } from './push-registrations';

export class SessionBadgeUpdates {
  private devices: ReadonlyMap<string, string> = new Map();
  private watcher?: AbortController;
  private latest?: number;
  private readonly stopRegistrations: () => void;

  public constructor(
    private readonly counts: SessionList['counts'],
    registrations: PushRegistrations,
    private readonly push: PushDelivery,
  ) {
    this.stopRegistrations = registrations.observeBadgeDevices((devices) =>
      this.registrationsChanged(devices),
    );
  }

  public close(): void {
    this.stopRegistrations();
    this.stopCounts();
  }

  private registrationsChanged(devices: ReadonlyMap<string, string>): void {
    const previous = this.devices;
    this.devices = devices;

    for (const id of previous.keys()) {
      if (!devices.has(id)) this.push.cancelBadge(id);
    }

    if (devices.size === 0) {
      this.stopCounts();
    } else if (!this.watcher) {
      const watcher = new AbortController();
      this.watcher = watcher;
      void this.observe(watcher.signal).catch(() => {
        if (watcher.signal.aborted) return;
        this.stopCounts();
        console.error('Could not observe Session badges');
      });
    } else if (this.latest !== undefined) {
      for (const [id, token] of devices)
        if (previous.get(id) !== token)
          this.push.enqueueBadge(id, token, this.latest);
    }
  }

  private async observe(signal: AbortSignal): Promise<void> {
    for await (const { attention } of this.counts(signal)) {
      if (signal.aborted || this.latest === attention) continue;
      this.latest = attention;

      for (const [id, token] of this.devices) {
        this.push.enqueueBadge(id, token, attention);
      }
    }
  }

  private stopCounts(): void {
    this.watcher?.abort();
    this.watcher = undefined;
    this.latest = undefined;
  }
}
