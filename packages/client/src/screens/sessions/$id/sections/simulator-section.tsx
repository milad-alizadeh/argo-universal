import {
  type SessionPanels,
  type SessionSimulator,
  simulatorCardRows,
  type SimulatorCardRow,
  SimulatorView,
  WorkbenchSimulators,
  type WorkbenchSection,
} from '#features/sessions';
import type { SessionSection } from './session-section';

export const simulatorTabKey = 'simulator';

// The Simulator is a sibling Inspector tab beside the Terminals; the Simulators card lists its devices.
export function simulatorSection(
  simulator: SessionSimulator | undefined,
  key: string,
): SessionSection | undefined {
  if (key !== simulatorTabKey || !simulator?.status.available) return undefined;

  return {
    key,
    title: simulatorTitle(simulator),
    icon: 'phone',
    offered: () => true,
    card: () => ({ summary: null }),
    tab: () => ({ body: <SimulatorView simulator={simulator} /> }),
  };
}

// The tab names the device that is open, as the Terminals' tabs name their Run.
const simulatorTitle = ({ status }: SessionSimulator): string =>
  status.devices.find(({ udid }) => udid === status.selected)?.name ??
  'Simulator';

// Opens a device where the App opens the Simulator, switching the view to it first when another device is open.
export function openSimulator(
  { simulator, show }: OpenSimulators,
  udid: string,
): void {
  if (udid !== simulator.status.selected) simulator.onSelect(udid);

  show();
}

export const workbenchSimulatorsKey = 'simulators';

export const simulatorsCardTitle = 'Simulators';

export interface OpenSimulators {
  simulator: SessionSimulator;
  rows: SimulatorCardRow[];
  // The page's way to show the Simulator: its Inspector tab, or a phone's own Simulator view.
  show: () => void;
}

// The Simulators the Session has open, or none, which draws no card.
export function openSimulators(
  simulator: SessionSimulator | undefined,
  showTab?: () => void,
): OpenSimulators | undefined {
  const show = simulator?.onShow ?? showTab;
  const rows = simulator ? simulatorCardRows(simulator.status) : [];

  return simulator && show && rows.length
    ? { simulator, rows, show }
    : undefined;
}

// The Simulators open for the Session, as the Runs card lists its Runs; no card while none is open.
export function simulatorsCard(
  simulator: SessionSimulator | undefined,
  panels: SessionPanels,
): WorkbenchSection[] {
  const open = openSimulators(simulator, () => panels.select(simulatorTabKey));

  if (!open) return [];

  return [
    {
      key: workbenchSimulatorsKey,
      title: simulatorsCardTitle,
      summary: (
        <WorkbenchSimulators
          rows={open.rows}
          viewShown={panels.state.shown === simulatorTabKey}
          onOpen={(udid) => openSimulator(open, udid)}
        />
      ),
    },
  ];
}
