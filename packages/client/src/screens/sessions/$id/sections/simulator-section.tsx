import type { SessionSimulator } from '#features/sessions';
import { SimulatorView } from '#features/sessions';
import type { SessionSection } from './session-section';

export const simulatorTabKey = 'simulator';

// The Simulator is a sibling Inspector tab beside the Terminals; it has no Workbench card of its own.
export function simulatorSection(
  simulator: SessionSimulator | undefined,
  key: string,
): SessionSection | undefined {
  if (key !== simulatorTabKey || !simulator?.status.available)
    return undefined;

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
