import type { PoolHost } from './simulator-pool';
import type { PoolDevice, PoolRecord } from './simulator-pool-plan';

/*
 * Ends the leases of `udids`: each leased device is cleared of the last holder's apps and goes back to the pool. A device that
 * cannot be cleared may still hold the last holder's data, so it is deleted instead.
 */
export async function clearEnded(
  host: PoolHost,
  record: PoolRecord,
  { udids, known }: { udids: readonly string[]; known?: readonly PoolDevice[] },
): Promise<void> {
  const listed = known ?? (await host.list());
  const ending = new Set(udids);

  record.leases = record.leases.filter(({ udid }) => !ending.has(udid));

  const clear = async (device: PoolDevice): Promise<void> => {
    await host.clear(device).catch(async () => {
      await host.remove(device.udid).catch(() => void 0);

      record.devices = record.devices.filter(
        ({ udid }) => udid !== device.udid,
      );
    });
  };

  await Promise.all(
    listed.flatMap((device) =>
      ending.has(device.udid) ? [clear(device)] : [],
    ),
  );
}
