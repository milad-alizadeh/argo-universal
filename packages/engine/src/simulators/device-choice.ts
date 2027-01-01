import type { SimulatorPhase } from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { holderKey } from './simulator-pool-plan';
import type {
  DevicePool,
  LeaseProgress,
  SimulatorsInput,
} from './simulator-ports';
import { StartFailure } from './simulator-start';
import {
  type CheckoutSimulator,
  deviceToOpen,
  failureOf,
  movedAway,
  refusal,
  startingAt,
} from './simulator-state';

type ChoicePorts = Pick<SimulatorsInput, 'host' | 'pool' | 'play'>;

interface Choice {
  // The device the request names, if any.
  named?: string;
  // The device this Checkout shows or last showed since the Server started.
  selected: string | null;
  // Told what a pool lease waits for, and when its device starts to boot.
  progress: LeaseProgress | undefined;
}

// Whether another Checkout leases the device.
async function leasedElsewhere(
  pool: DevicePool,
  checkout: RunCheckout,
  udid: string,
): Promise<boolean> {
  const holder = await pool.holder(udid);

  return holder !== undefined && holderKey(holder) !== holderKey(checkout);
}

// The device a Checkout shows stays, unless it is a pool device the Checkout no longer leases.
async function stillMine(
  pool: DevicePool,
  checkout: RunCheckout,
  udid: string,
): Promise<boolean> {
  const holder = await pool.holder(udid);

  if (holder) return holderKey(holder) === holderKey(checkout);

  return !(await pool.owns(udid));
}

/*
 * The device a Checkout opens (ADR-0074). A named device opens unless another Checkout leases it. Without one, or with a name
 * the backend does not know, as after the Checkout changed its Simulator Backend, it is the device the Checkout already shows, unless that is a pool device it no longer leases; otherwise the pool lends one, which is the one it leases when
 * it has one. Without a pool, the first booted iPhone opens, as before the pool.
 */
async function chooseDevice(
  { host, pool, play }: ChoicePorts,
  checkout: RunCheckout,
  { named, selected, progress }: Choice,
): Promise<string> {
  const listed = await host.list();

  // Without a pool, the device this Checkout's build last claimed is remembered across a Server restart.
  if (!pool)
    return deviceToOpen(listed, {
      named,
      remembered: selected ?? (await play?.store.claimedBy(checkout)),
    });

  if (named !== undefined && listed.some(({ udid }) => udid === named)) {
    if (await leasedElsewhere(pool, checkout, named))
      throw refusal('Another Checkout leases that device. Pick another one.');

    return named;
  }

  if (
    selected &&
    listed.some(({ udid }) => udid === selected) &&
    (await stillMine(pool, checkout, selected))
  )
    return selected;

  return pool.lease(checkout, progress).catch((error: Error) => {
    throw refusal(error.message);
  });
}

interface ShownChoice {
  named: string | undefined;
  state: CheckoutSimulator;
  // How often the Checkout had left this backend when the request came.
  departures: number;
  show: (phase: SimulatorPhase) => void;
  // Gives back what the pool lent the Checkout.
  giveBack: () => Promise<void>;
}

// Nothing shows on the device yet, or only why the last opening failed.
const blankOf = ({ phase, connection }: CheckoutSimulator): boolean =>
  connection === undefined && (phase === null || phase.kind === 'failed');

/*
 * A pool lease can wait for a free device. While nothing shows yet, the device step shows meanwhile; while the Mac is at its
 * cap, the wait shows instead, until the lease is lent and its device boots. A refusal shows why on the failure card as well
 * as to the caller.
 */
async function chooseShownDevice(
  input: ChoicePorts,
  checkout: RunCheckout,
  { named, state, show }: ShownChoice,
): Promise<string> {
  const blank = blankOf(state);
  let waited = false;

  if (blank && input.pool) show(startingAt('boot'));

  const progress: LeaseProgress | undefined = blank
    ? {
        waiting: (wait) => {
          waited = true;
          show({ kind: 'waiting', ...wait });
        },
        booting: () => {
          if (waited) show(startingAt('boot'));
        },
      }
    : undefined;

  try {
    return await chooseDevice(input, checkout, {
      named,
      selected: state.selected,
      progress,
    });
  } catch (error) {
    if (blank) show(failureOf(new StartFailure('boot', error), null));

    throw error;
  }
}

// The same, unless the Checkout changed its Simulator Backend meanwhile: the device it was lent then goes back unopened.
export async function chooseUnlessMoved(
  input: ChoicePorts,
  checkout: RunCheckout,
  choice: ShownChoice,
): Promise<string> {
  const { state, departures } = choice;

  if (state.departures !== departures) throw movedAway();

  const device = await chooseShownDevice(input, checkout, choice);

  if (state.departures === departures) return device;

  state.phase = null;
  await choice.giveBack();

  throw movedAway();
}
