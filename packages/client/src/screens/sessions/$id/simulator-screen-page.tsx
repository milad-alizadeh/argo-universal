import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { usePushedScreen } from '@repo/kit/pushed-screen';
import type { ReactElement } from 'react';
import {
  SimulatorPhoneView,
  simulatorDeviceMenu,
  type SessionSimulator,
} from '#features/sessions';

// The native header names the open device as its menu's checked row does; the menu switches to another device.
function SimulatorPage({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const { title, menu } = simulatorDeviceMenu(simulator);

  return (
    <Screen title={title ?? 'Simulator'} titleMenu={menu}>
      <SimulatorPhoneView simulator={simulator} />
    </Screen>
  );
}

/*
 * A phone opens the Simulator as a screen pushed on the root stack, which Back and the edge swipe leave. The Session's
 * page below it keeps its place and keeps the Simulator current. Leaving hands input back to the Agent when the person
 * held it. Returns the press that pushes the screen.
 */
export function useSimulatorScreen(simulator: SessionSimulator): () => void {
  return usePushedScreen({
    content: (): ReactElement => <SimulatorPage simulator={simulator} />,
    onExit: () => {
      if (simulator.status.control === 'person') simulator.onHandBack();
    },
  });
}
