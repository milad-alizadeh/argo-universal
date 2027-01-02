import type { DeviceConnection, SimulatorsInput } from './simulator-ports';
import type { CheckoutSimulator, Opening } from './simulator-state';

const defaultRetryMs = 2_000;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

interface LinkWatch {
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
  let attempts = 0;

  while (watch.current()) {
    attempts += 1;
    watch.lost(attempts);
    await delay(watch.retryMs ?? defaultRetryMs);

    const next = await watch.companions.connect(watch.device).catch(() => null);

    if (next && watch.current()) return next;
    next?.close();
  }

  return null;
}

/*
 * Watches a link. When it drops, the device and its Run are left alone: the same device is linked again until it answers or
 * the viewer moves on.
 */
async function keepLinked(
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

export function keepSimulatorLinked(
  {
    input,
    state,
    device,
    onChange,
  }: {
    input: SimulatorsInput;
    state: CheckoutSimulator;
    device: Opening['device'];
    onChange: () => void;
  },
  link: DeviceConnection,
): Promise<void> {
  const generation = state.linkGeneration;

  return keepLinked(
    {
      device,
      companions: input.companions,
      retryMs: input.retryMs,
      current: () => state.linkGeneration === generation,
      lost: (attempts) => {
        state.connection = undefined;
        state.reconnectAttempts = attempts;
        onChange();
      },
      regained: (next) => {
        state.connection = next;
        state.reconnectAttempts = undefined;
        onChange();
      },
    },
    link,
  );
}

function stopWatchingLink(state: CheckoutSimulator): void {
  state.linkGeneration += 1;
  state.connection?.close();
  state.connection = undefined;
  state.reconnectAttempts = undefined;
}

// Ends whatever start or reconnect is under way, and the link unless it is kept.
export function endLink(state: CheckoutSimulator, keep = false): void {
  state.generation += 1;
  state.cancel.abort();

  if (!keep) stopWatchingLink(state);
}
