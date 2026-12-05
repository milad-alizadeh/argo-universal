import type { RunCheckout } from '../runs';
import { holderKey } from './simulator-pool-plan';
import type { DevicePool, SimulatorsInput } from './simulator-ports';
import { deviceToOpen, refusal } from './simulator-state';

interface Choice {
  // The device the request names, if any.
  named?: string;
  // The device this Checkout shows or last showed since the Server started.
  selected: string | null;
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
 * The device a Checkout opens (ADR-0074). A named device opens unless another Checkout leases it. Otherwise the device it
 * already shows, unless that is a pool device it no longer leases; otherwise the pool lends one, which is the one it leases when
 * it has one. Without a pool, the first booted iPhone opens, as before the pool.
 */
export async function chooseDevice(
  { host, pool, play }: Pick<SimulatorsInput, 'host' | 'pool' | 'play'>,
  checkout: RunCheckout,
  { named, selected }: Choice,
): Promise<string> {
  const listed = await host.list();

  // Without a pool, the device this Checkout's build last claimed is remembered across a Server restart.
  if (!pool)
    return deviceToOpen(listed, {
      named,
      remembered: selected ?? (await play?.store.claimedBy(checkout)),
    });

  if (named !== undefined) {
    if (!listed.some(({ udid }) => udid === named))
      return deviceToOpen(listed, { named });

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

  return pool.lease(checkout).catch((error: Error) => {
    throw refusal(error.message);
  });
}
