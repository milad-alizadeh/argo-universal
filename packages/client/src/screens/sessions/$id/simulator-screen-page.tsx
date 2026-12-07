import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { usePushedScreen } from '@repo/kit/pushed-screen';
import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { useCSSVariable } from 'uniwind';
import { SimulatorPhoneView, type SessionSimulator } from '#features/sessions';

// The native header names the open device, as the Inspector's tab does.
/*
 * The picture is black edge to edge, so the header's title and Back draw light over it.
 */
function LightHeader(): ReactElement {
  const light = useCSSVariable('--color-white');
  const color = typeof light === 'string' ? light : undefined;

  return (
    <Stack.Screen
      options={{ headerTintColor: color, headerTitleStyle: { color } }}
    />
  );
}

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
        <LightHeader />
        <SimulatorPhoneView simulator={simulator} />
      </Screen>
    ),
    onExit: () => {
      if (simulator.status.control === 'person') simulator.onHandBack();
    },
  });
}
