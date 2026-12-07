import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { usePushedScreen } from '@repo/kit/pushed-screen';
import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { SimulatorPhoneView, type SessionSimulator } from '#features/sessions';

// The native header names the open device, as the Inspector's tab does.
// The picture is black edge to edge, so the header's title and Back draw light over it.
const lightHeader = {
  headerTintColor: '#ffffff',
  headerTitleStyle: { color: '#ffffff' },
} as const;

const titleOf = ({ status }: SessionSimulator): string =>
  status.devices.find(({ udid }) => udid === status.selected)?.name ??
  'Simulator';

/*
 * A phone opens the Simulator as a screen pushed on the root stack, which Back and the edge swipe leave. The Session's
 * page below it keeps its place and keeps the Simulator current. Leaving hands input back to the Agent when the person
 * held it. Returns the press that pushes the screen.
 */
export function useSimulatorScreen(simulator: SessionSimulator): () => void {
  return usePushedScreen({
    content: (): ReactElement => (
      <Screen title={titleOf(simulator)}>
        <Stack.Screen options={lightHeader} />
        <SimulatorPhoneView simulator={simulator} />
      </Screen>
    ),
    onExit: () => {
      if (simulator.status.control === 'person') simulator.onHandBack();
    },
  });
}
