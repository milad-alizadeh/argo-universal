import type { DeviceConnection, SimulatorsInput } from './simulator-ports';

const defaultRetryMs = 2_000;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface LinkWatch {
  device: string;
  companions: SimulatorsInput['companions'];
  retryMs?: number;
  // Whether the viewer is still on this device.
  current: () => boolean;
  lost: (attempts: number) => void;
  regained: (link: DeviceConnection) => void;
}

// Tries the same device again, after a wait each time, until it answers or the viewer moves on.
async function relink(watch: LinkWatch): Promise<DeviceConnection | null> {
  for (let attempts = 1; watch.current(); attempts += 1) {
    watch.lost(attempts);
    await delay(watch.retryMs ?? defaultRetryMs);

    const next = await watch.companions
      .connect(watch.device)
      .catch(() => null);

    if (next && watch.current()) return next;
    next?.close();
  }

  return null;
}

/*
 * Watches a link. When it drops, the device and its Run are left alone: the same device is linked again until it answers or
 * the viewer moves on.
 */
export async function keepLinked(
  watch: LinkWatch,
  first: DeviceConnection,
): Promise<void> {
  let link = first;

  while (watch.current()) {
    await link.closed;

    const next = await relink(watch);

    if (!next) return;
    link = next;
    watch.regained(next);
  }
}
