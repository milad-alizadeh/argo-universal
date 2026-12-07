import type {
  RunConfigurationStatus,
  SimulatorDevice,
  SimulatorPhase,
  SimulatorStatus,
} from '@repo/contracts';
import { deviceIcon } from './simulator-device-rows';

// One Simulator open for the Session, as a Workbench row draws it.
export interface SimulatorCardRow {
  udid: string;
  title: string;
  detail: string | undefined;
  icon: ReturnType<typeof deviceIcon>;
  status: RunConfigurationStatus;
  // Whether the Simulator view has this device open.
  selected: boolean;
}

const phaseStatus: Record<SimulatorPhase['kind'], RunConfigurationStatus> = {
  starting: 'starting',
  reconnecting: 'starting',
  choose: 'starting',
  live: 'ready',
  'metro-stopped': 'ready',
  failed: 'crashed',
};

function statusOf(
  device: SimulatorDevice,
  { selected, phase }: Pick<SimulatorStatus, 'selected' | 'phase'>,
): RunConfigurationStatus {
  if (device.udid === selected && phase) return phaseStatus[phase.kind];

  return device.booted ? 'ready' : 'stopped';
}

const leasedHere = ({ use }: SimulatorDevice): boolean =>
  use?.kind === 'leased' && use.current;

const detailOf = ({ modelName, name, iosVersion }: SimulatorDevice): string =>
  [modelName ?? name, iosVersion && `iOS ${iosVersion}`]
    .filter(Boolean)
    .join(' · ');

/*
 * The Simulators open for the Session: the Simulator Pool device lent to its Checkout (ADR-0074), which every Session on
 * that Checkout shares. None while no app in the Checkout can open in a Simulator.
 */
export function simulatorCardRows(status: SimulatorStatus): SimulatorCardRow[] {
  if (!status.available) return [];

  return status.devices
    .filter(leasedHere)
    .map((device) => ({
      udid: device.udid,
      title: device.name,
      detail: detailOf(device) || undefined,
      icon: deviceIcon(device.family),
      status: statusOf(device, status),
      selected: device.udid === status.selected,
    }));
}

// A device that is booting or booted is live work, badged as a running Background Task is.
export const simulatorIsRunning = ({ status }: SimulatorCardRow): boolean =>
  status === 'starting' || status === 'ready';

// What a row's mark says to a screen reader.
export const simulatorStatusLabel: Record<RunConfigurationStatus, string> = {
  starting: 'Starting',
  ready: 'Running',
  crashed: 'Could not start',
  stopped: 'Shut down',
  lost: 'Lost',
};
