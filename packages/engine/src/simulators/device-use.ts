import type { SimulatorDevice, SimulatorDeviceUse } from '@repo/contracts';
import type { RunCheckout } from '../runs';
import { holderKey } from './simulator-pool-plan';
import {
  checkoutFolders,
  type DevicePool,
  type SimulatorsInput,
} from './simulator-ports';
import { bootedFirst } from './simulator-state';

type Ports = Pick<SimulatorsInput, 'host' | 'pool' | 'holders'>;

/*
 * Whether something other than Argo booted this device: an Outside Simulator (ADR-0074). It counts against the Mac's cap, reads
 * as booted outside Argo in the device list, and only a person shuts it down. A shut-down device of nobody's is not one, and
 * without a pool no device is.
 */
export const isOutside = async (
  pool: DevicePool | undefined,
  { udid, booted }: SimulatorDevice,
): Promise<boolean> => booted && pool !== undefined && !(await pool.owns(udid));

async function useOf(
  { pool, holders = checkoutFolders }: Ports & { pool: DevicePool },
  asking: RunCheckout,
  device: SimulatorDevice,
): Promise<SimulatorDeviceUse | undefined> {
  const holder = await pool.holder(device.udid);

  if (holder)
    return {
      kind: 'leased',
      ...(await holders.of(holder)),
      current: holderKey(holder) === holderKey(asking),
    };

  if (await isOutside(pool, device)) return { kind: 'outside' };

  return (await pool.owns(device.udid)) ? { kind: 'spare' } : undefined;
}

/*
 * The devices, booted first, each pool device marked with who holds it (ADR-0074): a Checkout, or no one. A booted device the
 * pool does not own reads as booted outside Argo; a shut-down one of the person's stays unmarked.
 */
export async function listDevices(
  ports: Ports,
  asking: RunCheckout,
): Promise<SimulatorDevice[]> {
  const devices = bootedFirst(await ports.host.list());
  const { pool } = ports;

  if (!pool) return devices;

  return Promise.all(
    devices.map(async (device) => {
      const use = await useOf({ ...ports, pool }, asking, device);

      return use ? { ...device, use } : device;
    }),
  );
}
