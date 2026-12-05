import type { SimulatorDevice, SimulatorStatus } from '@repo/contracts';

export function deviceTitle({
  name,
  modelName,
  iosVersion,
}: SimulatorDevice): string {
  const title =
    modelName && modelName !== name ? `${name} · ${modelName}` : name;

  return iosVersion ? `${title} · iOS ${iosVersion}` : title;
}

export interface DeviceRow {
  // The menu keys its rows by this, so it is the UDID: two devices can share a title.
  id: string;
  label: string;
  family: SimulatorDevice['family'];
  selected: boolean;
}

// Booted devices come first, in the order the Server lists them.
export const deviceRows = ({
  devices,
  selected,
}: Pick<SimulatorStatus, 'devices' | 'selected'>): DeviceRow[] =>
  devices.map((device) => ({
    id: device.udid,
    label: deviceTitle(device),
    family: device.family,
    selected: device.udid === selected,
  }));
