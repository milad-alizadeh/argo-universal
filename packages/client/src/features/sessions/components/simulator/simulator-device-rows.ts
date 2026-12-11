import type { SimulatorDevice, SimulatorStatus } from '@repo/contracts';

function deviceTitle({ name, modelName, iosVersion }: SimulatorDevice): string {
  const title =
    modelName && modelName !== name ? `${name} · ${modelName}` : name;

  return iosVersion ? `${title} · iOS ${iosVersion}` : title;
}

// A device's icon in the chip and the menus: an iPad's own, else a phone.
export const deviceIcon = (
  family: SimulatorDevice['family'] | undefined,
): 'ipad' | 'phone' => (family === 'ipad' ? 'ipad' : 'phone');

// The dot's look: solid for the device this Checkout leases, a ring for another Checkout's, none for the rest.
type DeviceMark = 'current' | 'other' | 'none';

export interface DeviceRow {
  // The menu keys its rows by this, so it is the UDID: two devices can share a title.
  id: string;
  // Line one: the holder's Session, a spare's name, or a person's device named as it always was.
  title: string;
  // Line two; a person's device has none.
  detail: string | undefined;
  mark: DeviceMark;
  family: SimulatorDevice['family'];
  selected: boolean;
  // A hairline sits above the first device nobody holds, when devices are held above it.
  divided: boolean;
}

// What a device booted by a person or another tool reads as: its own name, and the one fact Argo knows about it.
const outsideDetail = 'Booted outside Argo';

const joined = (parts: (string | undefined)[]): string =>
  parts.filter((part): part is string => Boolean(part)).join(' · ');

const modelOf = ({ modelName, name }: SimulatorDevice): string =>
  modelName ?? name;

type Leased = Extract<NonNullable<SimulatorDevice['use']>, { kind: 'leased' }>;

// A held device reads as its Session over its Project, Checkout and model; with no Session the Checkout leads.
function heldText(
  device: SimulatorDevice,
  { session, project, checkout, current }: Leased,
): Pick<DeviceRow, 'title' | 'detail'> {
  return {
    title: session ?? checkout,
    detail: joined([
      current ? 'In use now' : undefined,
      project,
      session === null ? undefined : checkout,
      modelOf(device),
    ]),
  };
}

function textOf(device: SimulatorDevice): Pick<DeviceRow, 'title' | 'detail'> {
  const { use } = device;

  if (use?.kind === 'leased') return heldText(device, use);

  if (use?.kind === 'outside')
    return { title: deviceTitle(device), detail: outsideDetail };

  if (use?.kind === 'spare')
    return {
      title: device.name,
      detail: joined([
        'Spare',
        modelOf(device),
        device.iosVersion ? `iOS ${device.iosVersion}` : undefined,
      ]),
    };

  return { title: deviceTitle(device), detail: undefined };
}

const markOf = ({ use }: SimulatorDevice): DeviceMark => {
  if (use?.kind !== 'leased') return 'none';

  return use.current ? 'current' : 'other';
};

// What a person can shut down to make room for a lease: one row per Simulator booted outside Argo.
export interface OutsideShutdown {
  udid: string;
  label: string;
  // Argo cannot tell whether another tool's device is busy, so the row reads as the destructive action it is.
  tone: 'danger';
}

/*
 * The Simulators booted outside Argo, as the actions that shut them down (ADR-0074). Argo counts them against the Mac's cap and
 * never shuts one down itself, so this is how a person makes room.
 */
export const outsideShutdowns = ({
  devices,
}: Pick<SimulatorStatus, 'devices'>): OutsideShutdown[] =>
  devices
    .filter(({ use }) => use?.kind === 'outside')
    .map(({ udid, name }) => ({
      udid,
      label: `Shut down ${name}`,
      tone: 'danger' as const,
    }));

// The groups, top to bottom.
const groups = { current: 0, other: 1, spare: 2, person: 3 } as const;

const rank = ({ use }: SimulatorDevice): number => {
  if (use?.kind === 'leased')
    return use.current ? groups.current : groups.other;

  return use?.kind === 'spare' ? groups.spare : groups.person;
};

// This Checkout's device first, then the other holders', then spares and the person's own, each in the Server's order.
export function deviceRows({
  devices,
  selected,
}: Pick<SimulatorStatus, 'devices' | 'selected'>): DeviceRow[] {
  const ordered = [...devices].sort((a, b) => rank(a) - rank(b));
  const firstFree = ordered.findIndex((device) => rank(device) >= groups.spare);

  return ordered.map((device, index) => ({
    id: device.udid,
    ...textOf(device),
    mark: markOf(device),
    family: device.family,
    selected: device.udid === selected,
    divided: index > 0 && index === firstFree,
  }));
}
