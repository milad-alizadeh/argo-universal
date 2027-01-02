import type { SimulatorBackend, SimulatorStatus } from '@repo/contracts';

export interface BackendRow {
  backend: SimulatorBackend;
  label: string;
  selected: boolean;
}

const labels: Record<SimulatorBackend, string> = {
  apple: 'Apple Simulator',
  peach: 'Peach',
};

// The heading over the rows in both device menus.
export const backendHeading = 'Run on';

// The Simulator Backends the person can choose between, the Checkout's own checked; none while there is only one (ADR-0085).
export const backendRows = ({
  backend = 'apple',
  backends = [],
}: Pick<SimulatorStatus, 'backend' | 'backends'>): BackendRow[] =>
  backends.length > 1
    ? backends.map((each) => ({
        backend: each,
        label: labels[each],
        selected: each === backend,
      }))
    : [];
