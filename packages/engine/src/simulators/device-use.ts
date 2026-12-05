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

async function useOf(
  { pool, holders = checkoutFolders }: Ports & { pool: DevicePool },
  asking: RunCheckout,
  udid: string,
): Promise<SimulatorDeviceUse | undefined> {
  const holder = await pool.holder(udid);

  if (!holder) return (await pool.owns(udid)) ? { kind: 'spare' } : undefined;

  return {
    kind: 'leased',
    ...(await holders.of(holder)),
    current: holderKey(holder) === holderKey(asking),
  };
}

/*
 * The devices, booted first, each pool device marked with who holds it (ADR-0074): a Checkout, or no one. A device the person
 * made stays unmarked.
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
      const use = await useOf({ ...ports, pool }, asking, device.udid);

      return use ? { ...device, use } : device;
    }),
  );
}
