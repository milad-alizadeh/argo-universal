import type { RunCheckout } from '../runs';

// A device as the pool sees it in `simctl list devices -j`, of any family or runtime.
export interface PoolDevice {
  udid: string;
  name: string;
  booted: boolean;
  runtime: string;
  deviceType: string;
  // When the device was last used, in epoch ms; unknown on an older Xcode.
  lastUsedAt?: number;
}

// What the pool makes: one device type on one runtime.
export interface PoolTemplate {
  deviceType: string;
  runtime: string;
}

// A Checkout's hold on one pool device.
interface Lease {
  udid: string;
  checkout: RunCheckout;
  leasedAt: number;
  // Refreshed whenever the Checkout's Simulator is used, so an idle lease ends.
  usedAt: number;
}

// The pool's own devices and who holds them, kept across Server restarts.
export interface PoolRecord {
  devices: { udid: string; name: string }[];
  leases: Lease[];
}

export const emptyRecord = (): PoolRecord => ({ devices: [], leases: [] });

export const holderKey = ({ projectId, checkoutPath }: RunCheckout): string =>
  JSON.stringify([projectId, checkoutPath]);

const poolName = 'Argo Pool';

export type DevicePick =
  | { kind: 'held'; udid: string }
  | { kind: 'claim'; udid: string }
  | { kind: 'create' };

const fits = (device: PoolDevice, template: PoolTemplate): boolean =>
  device.deviceType === template.deviceType &&
  device.runtime === template.runtime;

// The pool's devices that are listed and that no Checkout leases.
export function freeDevices(
  record: PoolRecord,
  listed: readonly PoolDevice[],
): PoolDevice[] {
  const owned = new Set(record.devices.map(({ udid }) => udid));
  const leased = new Set(record.leases.map(({ udid }) => udid));

  return listed.filter(({ udid }) => owned.has(udid) && !leased.has(udid));
}

/*
 * The device a Checkout gets: the one it already leases, else a free booted pool device of the pool's type and runtime, else a
 * free shut-down one, else a new one. Only the pool's own devices are ever lent, so a person's device and one another Checkout
 * leases are never taken.
 */
export function pickDevice(
  record: PoolRecord,
  listed: readonly PoolDevice[],
  { checkout, template }: { checkout: RunCheckout; template: PoolTemplate },
): DevicePick {
  const key = holderKey(checkout);
  const present = new Set(listed.map(({ udid }) => udid));

  const held = record.leases.find(
    (lease) => holderKey(lease.checkout) === key && present.has(lease.udid),
  );

  if (held) return { kind: 'held', udid: held.udid };

  const free = freeDevices(record, listed).filter((device) =>
    fits(device, template),
  );

  const chosen = free.find(({ booted }) => booted) ?? free[0];

  return chosen ? { kind: 'claim', udid: chosen.udid } : { kind: 'create' };
}

// How many leases are of devices still listed: those holding a slot of the cap.
function leasedCount(
  record: PoolRecord,
  listed: readonly PoolDevice[],
): number {
  const present = new Set(listed.map(({ udid }) => udid));

  return record.leases.filter(({ udid }) => present.has(udid)).length;
}

// How many Simulators are booted on this Mac, whoever booted them.
export const bootedCount = (listed: readonly PoolDevice[]): number =>
  listed.filter(({ booted }) => booted).length;

/*
 * What this Server has in use on the Mac: its leases of listed devices, and its own booted devices, a booted spare among them.
 * Nothing in use is what reserves a Server its first lease, so a booted spare never buys that reservation.
 */
function inUseHere(record: PoolRecord, listed: readonly PoolDevice[]): number {
  const owned = new Set(record.devices.map(({ udid }) => udid));

  const booted = listed.filter(
    ({ udid, booted: on }) => on && owned.has(udid),
  ).length;

  return Math.max(leasedCount(record, listed), booted);
}

/*
 * The names of the booted Simulators the pool does not own: a person's own device, and one some other tool on the Mac booted,
 * whatever it is. Argo counts them and reports them, and never shuts one down or deletes it (ADR-0074).
 */
export function outsideBooted(
  record: PoolRecord,
  listed: readonly PoolDevice[],
): string[] {
  const owned = new Set(record.devices.map(({ udid }) => udid));

  return listed.flatMap(({ udid, booted, name }) =>
    booted && !owned.has(udid) ? [name] : [],
  );
}

// Why a lease must wait: how many Simulators are in use, and the names of those booted outside the pool.
export interface Crowded {
  held: number;
  outside: string[];
}

/*
 * Whether a lease must wait for the cap, and what is in use when it must. A device the Checkout holds or one already booted adds
 * no booted Simulator, so only the leases count; one that has to boot is held back by every booted Simulator on the Mac. A
 * Server with nothing of its own in use is never held back, so Simulators booted outside Argo can crowd its leases but never
 * starve them of the first one.
 */
export function crowding({
  record,
  listed,
  pick,
  cap,
}: {
  record: PoolRecord;
  listed: readonly PoolDevice[];
  pick: DevicePick;
  cap: number;
}): Crowded | undefined {
  if (pick.kind === 'held') return void 0;

  const booting =
    pick.kind === 'create' ||
    !listed.some(({ udid, booted }) => udid === pick.udid && booted);

  if (inUseHere(record, listed) === 0) return void 0;

  const leased = leasedCount(record, listed);
  const count = booting ? Math.max(leased, bootedCount(listed)) : leased;

  return count >= cap
    ? { held: count, outside: outsideBooted(record, listed) }
    : void 0;
}

/*
 * The lease a Checkout at the cap may take over: another Checkout's lease of a listed device that no Session owns any more, else
 * the stalest one nobody watches and nobody has used for `activeMs`. Undefined when every lease is in use.
 */
export function reclaimable(
  record: PoolRecord,
  listed: readonly PoolDevice[],
  {
    checkout,
    now,
    busy,
    owned,
    activeMs,
  }: {
    checkout: RunCheckout;
    now: number;
    busy: (checkout: RunCheckout) => boolean;
    owned: (checkout: RunCheckout) => boolean;
    activeMs: number;
  },
): Lease | undefined {
  const present = new Set(listed.map(({ udid }) => udid));
  const key = holderKey(checkout);

  const others = record.leases.filter(
    (lease) => present.has(lease.udid) && holderKey(lease.checkout) !== key,
  );

  const orphan = others.find((lease) => !owned(lease.checkout));

  if (orphan) return orphan;

  return others
    .filter(
      (lease) => !busy(lease.checkout) && now - lease.usedAt > activeMs,
    )
    .sort((a, b) => a.usedAt - b.usedAt)[0];
}

// Records the Checkout's lease of a device as used now: a lease it already holds is refreshed, else one is added.
export function recordLease(
  record: PoolRecord,
  { udid, checkout, now }: { udid: string; checkout: RunCheckout; now: number },
): void {
  const held = record.leases.find((lease) => lease.udid === udid);

  if (held) held.usedAt = now;
  else record.leases.push({ udid, checkout, leasedAt: now, usedAt: now });
}

/*
 * Whether the pool is warm: spares are kept from the first lease since the Server started until no lease has been used for
 * `coolMs`.
 */
export function isWarm(
  record: PoolRecord,
  {
    lentAt,
    now,
    coolMs,
  }: { lentAt: number | undefined; now: number; coolMs: number },
): boolean {
  if (lentAt === undefined) return false;

  const lastUse = Math.max(
    lentAt,
    ...record.leases.map(({ usedAt }) => usedAt),
  );

  return now - lastUse < coolMs;
}

export interface PoolPlan {
  remove: string[];
  boot: string[];
  shutdown: string[];
  create: number;
}

// Whether a spare is kept booted, which costs memory and a boot, or shut down, which costs only disk.
export type SpareState = 'booted' | 'shutdown';

export interface PoolLimits {
  // Free devices kept ready while the pool is warm, in the state `spareState` says.
  spares: number;
  spareState: SpareState;
  // Free devices kept in all; more are deleted.
  keep: number;
}

const udidsOf = (devices: readonly PoolDevice[], booted: boolean): string[] =>
  devices.flatMap((device) => (device.booted === booted ? [device.udid] : []));

interface KeptDevices {
  kept: PoolDevice[];
  remove: string[];
}

// The free devices to keep, booted first, and the rest to delete: any of another type or runtime, and any beyond `keep`.
function keptAndRemoved(
  free: readonly PoolDevice[],
  template: PoolTemplate | undefined,
  keep: number,
): KeptDevices {
  const isStale = (device: PoolDevice): boolean =>
    template !== undefined && !fits(device, template);

  const fitting = free.filter((device) => !isStale(device));

  const ordered = [
    ...fitting.filter(({ booted }) => booted),
    ...fitting.filter(({ booted }) => !booted),
  ];

  return {
    kept: ordered.slice(0, keep),
    remove: [...free.filter(isStale), ...ordered.slice(keep)].map(
      ({ udid }) => udid,
    ),
  };
}

/*
 * What to do with the free devices: delete any of another type or runtime and any beyond `keep`, then, while the pool is warm,
 * keep `spares` of them: booted ones boot the shut-down ones before creating any, shut-down ones are only made, and every free
 * device is shut down. A cold pool shuts its free devices down and makes none.
 */
export function planPool(
  free: readonly PoolDevice[],
  {
    template,
    warm,
    limits,
  }: {
    template: PoolTemplate | undefined;
    warm: boolean;
    limits: PoolLimits;
  },
): PoolPlan {
  const { kept, remove } = keptAndRemoved(free, template, limits.keep);
  const booted = udidsOf(kept, true);

  if (!warm || !template)
    return { remove, boot: [], shutdown: booted, create: 0 };

  const spares = Math.min(limits.spares, limits.keep);

  if (limits.spareState === 'shutdown')
    return {
      remove,
      boot: [],
      shutdown: booted,
      create: Math.max(0, spares - kept.length),
    };

  const need = Math.max(0, spares - booted.length);
  const boot = udidsOf(kept, false).slice(0, need);

  return {
    remove,
    boot,
    shutdown: booted.slice(spares),
    create: need - boot.length,
  };
}

export interface SweepLimits {
  // A lease ends after this long with its Checkout's Simulator idle.
  idleMs: number;
  // A hand-made device is deleted only once it has been unused this long.
  legacyAgeMs: number;
}

export interface SweepPlan {
  release: Lease[];
  forget: string[];
  legacy: string[];
}

// Devices Sessions made by hand before the pool: named `Argo …`, but not the pool's own name.
const legacyName = /^Argo (?!Pool \d)/u;

/*
 * What a sweep ends and deletes: leases idle too long and those of Checkouts no Session owns any more, registry entries whose
 * device is gone, and shut-down hand-made `Argo …` devices unused for a day. A booted device, or one whose last use is unknown,
 * is never a legacy device to delete.
 */
export function planSweep(
  record: PoolRecord,
  listed: readonly PoolDevice[],
  {
    now,
    busy,
    owned: hasOwner = (): boolean => true,
    limits,
  }: {
    now: number;
    busy: (checkout: RunCheckout) => boolean;
    owned?: (checkout: RunCheckout) => boolean;
    limits: SweepLimits;
  },
): SweepPlan {
  const present = new Set(listed.map(({ udid }) => udid));
  const owned = new Set(record.devices.map(({ udid }) => udid));

  const release = record.leases.filter(
    (lease) =>
      present.has(lease.udid) &&
      (!hasOwner(lease.checkout) ||
        (!busy(lease.checkout) && now - lease.usedAt > limits.idleMs)),
  );

  const forget = record.devices
    .map(({ udid }) => udid)
    .filter((udid) => !present.has(udid));

  const legacy = listed.flatMap(({ udid, name, booted, lastUsedAt }) =>
    !owned.has(udid) &&
    !booted &&
    legacyName.test(name) &&
    lastUsedAt !== undefined &&
    now - lastUsedAt > limits.legacyAgeMs
      ? [udid]
      : [],
  );

  return { release, forget, legacy };
}

// The next free `Argo Pool <n>` name.
export function nextPoolName(record: PoolRecord): string {
  const taken = new Set(record.devices.map(({ name }) => name));
  let number = 1;

  while (taken.has(`${poolName} ${number}`)) number += 1;

  return `${poolName} ${number}`;
}

interface ListedRuntime {
  identifier: string;
  version?: string;
  isAvailable?: boolean;
  supportedDeviceTypes?: { identifier: string; name: string }[];
}

const versionParts = (version: string | undefined): number[] =>
  (version ?? '0').split('.').map(Number);

const newer = (a: number[], b: number[]): number => {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);

    if (difference !== 0) return difference;
  }

  return 0;
};

// A plain iOS runtime; one built for a single model, such as `iOS-27-2-iPhone19-4`, is not.
const plainIos = /\.iOS-\d+(?:-\d+){0,2}$/u;

const proNumber = /^iPhone (\d+) Pro$/u;

/*
 * The newest installed plain iOS runtime and its newest `iPhone <n> Pro`, or its first iPhone when it has no Pro. Undefined when
 * this Mac has no iOS runtime with an iPhone.
 */
export function templateOf(
  runtimes: readonly ListedRuntime[],
): PoolTemplate | undefined {
  const usable = runtimes
    .filter(
      ({ identifier, isAvailable }) =>
        isAvailable !== false && plainIos.test(identifier),
    )
    .sort((a, b) => newer(versionParts(b.version), versionParts(a.version)));

  for (const runtime of usable) {
    const iphones = (runtime.supportedDeviceTypes ?? []).filter(({ name }) =>
      name.startsWith('iPhone'),
    );

    const pro = iphones
      .flatMap((type) => {
        const number = proNumber.exec(type.name)?.[1];

        return number ? [{ type, number: Number(number) }] : [];
      })
      .sort((a, b) => b.number - a.number)[0]?.type;

    const chosen = pro ?? iphones[0];

    if (chosen)
      return { deviceType: chosen.identifier, runtime: runtime.identifier };
  }

  return undefined;
}
