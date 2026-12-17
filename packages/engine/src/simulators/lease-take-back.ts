import type { RunCheckout } from '../runs';
import type { PoolHost, PoolRegistry } from './simulator-pool';
import {
  type Crowded,
  crowding,
  type DevicePick,
  holderKey,
  type Lease,
  pickDevice,
  type PoolDevice,
  type PoolRecord,
  type PoolTemplate,
} from './simulator-pool-plan';
import type { PoolSettings } from './simulator-pool-settings';
import type { LeaseUse } from './simulator-ports';

// Until the Simulators say otherwise, no lease is in use and every Checkout has an open Session.
export const unobserved: LeaseUse = {
  busy: () => false,
  inSession: () => true,
  ended: () => void 0,
};

/*
 * The lease a Checkout at the cap takes back: another Checkout's lease of a booted device that no open Session uses any more,
 * else the stalest one not in use and unused for `activeMs`. Only a booted device makes room, since lending it boots nothing.
 * Undefined when every such lease is in use.
 */
export function leaseToTakeBack(
  record: PoolRecord,
  listed: readonly PoolDevice[],
  {
    checkout,
    now,
    use: { busy, inSession },
    activeMs,
  }: {
    checkout: RunCheckout;
    now: number;
    use: Pick<LeaseUse, 'busy' | 'inSession'>;
    activeMs: number;
  },
): Lease | undefined {
  const booted = new Set(
    listed.flatMap(({ udid, booted: on }) => (on ? [udid] : [])),
  );

  const key = holderKey(checkout);

  const others = record.leases.filter(
    (lease) => booted.has(lease.udid) && holderKey(lease.checkout) !== key,
  );

  const orphan = others.find((lease) => !inSession(lease.checkout));

  if (orphan) return orphan;

  return others
    .filter((lease) => !busy(lease.checkout) && now - lease.usedAt > activeMs)
    .sort((a, b) => a.usedAt - b.usedAt)[0];
}

// Stamps every lease whose Simulator is in use as used now; any other keeps the time it was last used.
export function stampInUse(
  record: PoolRecord,
  { busy, now }: { busy: LeaseUse['busy']; now: number },
): void {
  for (const lease of record.leases)
    if (busy(lease.checkout)) lease.usedAt = now;
}

interface TakeBack {
  registry: PoolRegistry;
  use: LeaseUse;
  now: number;
  settings: Pick<PoolSettings, 'maxLeased' | 'activeMs'>;
  // Ends leases as the pool does: each device is cleared and freed, and waiting leases wake.
  end: (udids: string[], listed: readonly PoolDevice[]) => Promise<void>;
}

/*
 * At the cap, ends the idle lease `leaseToTakeBack` picks so the asking Checkout can be lent its device, and tells the
 * Simulators so that Checkout's viewer lets it go. Whether a lease was taken back.
 */
export async function takeBackIdle(
  record: PoolRecord,
  {
    checkout,
    listed,
  }: { checkout: RunCheckout; listed: readonly PoolDevice[] },
  { registry, use, now, settings, end }: TakeBack,
): Promise<boolean> {
  const idle = leaseToTakeBack(record, listed, {
    checkout,
    now,
    use,
    activeMs: settings.activeMs,
  });

  if (!idle) return false;

  await end([idle.udid], listed);
  use.ended(idle.checkout, idle.udid);
  await registry.write(record);

  return true;
}

interface Placing extends TakeBack {
  checkout: RunCheckout;
  template: PoolTemplate;
  host: PoolHost;
}

type Placed = { pick: DevicePick; listed: PoolDevice[] } | Crowded;

/*
 * The device to lend and the devices listed, or what is in use when the Mac is at the cap. At the cap it takes back one idle
 * lease first: a booted device adds no booted Simulator when it is lent, so one always makes room.
 */
export async function placeLease(
  record: PoolRecord,
  placing: Placing,
): Promise<Placed> {
  const { checkout, template, host, settings } = placing;

  const look = async (): Promise<Placed> => {
    const listed = await host.list();
    const pick = pickDevice(record, listed, { checkout, template });

    const cap = settings.maxLeased;

    return crowding({ record, listed, pick, cap }) ?? { pick, listed };
  };

  const first = await look();

  if (!('held' in first)) return first;

  const taken = await takeBackIdle(
    record,
    { checkout, listed: await host.list() },
    placing,
  );

  return taken ? look() : first;
}
