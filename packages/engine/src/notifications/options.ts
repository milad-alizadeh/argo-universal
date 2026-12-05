export interface NotificationOptions {
  attentionLeaseMs?: number;
  retryMs?: number;
  lifetimeMs?: number;
  readOutGraceMs?: number;
  /** Epoch milliseconds; tests drive it to age leases and queued events. */
  now?: () => number;
}

export const defaultAttentionLeaseMs = 30_000;

const defaultRetryMs = 2000;

export const defaultLifetimeMs = 60_000;

// Give a matching Read-out time to finish on its own Device.
const defaultReadOutGraceMs = 3500;

export const notificationQueueLimit = 64;

// How long a phone push stays worth sending.
export const pushLifetimeMs = 60_000;

export const recentNotificationLimit = 2048;

export function notificationOptions(
  options: NotificationOptions = {},
): Required<NotificationOptions> {
  return {
    attentionLeaseMs: duration(
      options.attentionLeaseMs,
      defaultAttentionLeaseMs,
    ),
    retryMs: duration(options.retryMs, defaultRetryMs),
    lifetimeMs: duration(options.lifetimeMs, defaultLifetimeMs),
    readOutGraceMs: duration(options.readOutGraceMs, defaultReadOutGraceMs),
    now: options.now ?? Date.now,
  };
}

const duration = (value: number | undefined, fallback: number): number =>
  value ?? fallback;
