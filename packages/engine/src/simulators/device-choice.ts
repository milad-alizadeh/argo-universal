import type { RunCheckout } from '../runs';
import { holderKey } from './simulator-pool-plan';
import type { DevicePool, SimulatorHost } from './simulator-ports';
import { deviceToOpen, refusal } from './simulator-state';

interface Choice {
  host: SimulatorHost;
  pool?: DevicePool;
  checkout: RunCheckout;
  // The device the request names, if any.
  named?: string;
  // The device this Checkout shows or last showed since the Server started.
  selected: string | null;
  // The device this Checkout's build last claimed, which a Server restart does not forget. Without a pool only.
  claimed: () => Promise<string | undefined>;
}

/*
 * The device a Checkout opens (ADR-0074). A named device opens unless another Checkout leases it. Otherwise the device it
 * already shows, unless that is a pool device it no longer leases; otherwise the pool lends one, which is the one it leases when
 * it has one. Without a pool, the first booted iPhone opens, as before the pool.
 */
export async function chooseDevice({
  host,
  pool,
  checkout,
  named,
  selected,
  claimed,
}: Choice): Promise<string> {
  const listed = await host.list();

  if (!pool)
    return deviceToOpen(listed, {
      named,
      remembered: selected ?? (await claimed()),
    });

  const mine = holderKey(checkout);

  const usable = async (udid: string): Promise<boolean> => {
    const holder = await pool.holder(udid);

    if (holder) return holderKey(holder) === mine;

    return !(await pool.owns(udid));
  };

  if (named !== undefined) {
    if (!listed.some(({ udid }) => udid === named))
      return deviceToOpen(listed, { named });

    if (!(await usable(named)))
      throw refusal('Another Checkout leases that device. Pick another one.');

    return named;
  }

  if (
    selected &&
    listed.some(({ udid }) => udid === selected) &&
    (await usable(selected))
  )
    return selected;

  return pool.lease(checkout).catch((error: Error) => {
    throw refusal(error.message);
  });
}
