import { Action } from '@repo/kit/primitives/actions/action';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import { usePushedScreen } from '@repo/kit/pushed-screen';
import { useRouter } from 'expo-router';
import type { ReactElement } from 'react';
import {
  isPersonDriving,
  SimulatorPhoneView,
  simulatorDeviceMenu,
  type SessionSimulator,
} from '#features/sessions';

/*
 * The native header names the open device as its menu's checked row does; the menu switches to another device. Close
 * is the sheet's one way out, since no swipe dismisses it. While the person drives the device the page goes immersive,
 * and the view's own menu holds Close. The image fills the device and its overlay controls inset themselves.
 */
function SimulatorPage({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const { title, menu } = simulatorDeviceMenu(simulator);
  const router = useRouter();
  const close = (): void => router.back();

  return (
    <Screen
      title={title ?? 'Simulator'}
      titleMenu={menu}
      edges={[]}
      immersive={isPersonDriving(simulator)}
      actions={<Action label="Close" icon="close" onPress={close} />}
    >
      <SimulatorPhoneView simulator={simulator} onClose={close} />
    </Screen>
  );
}

/*
 * A phone opens the Simulator as a full-size sheet over the root stack, which only its header's Close leaves: every
 * swipe over the picture is the device's, so neither the edge swipe of a pushed page nor a sheet's drag may take one.
 * The Session's page below it keeps its place and keeps the Simulator current. Leaving hands input back to the Agent
 * when the person held it. Returns the press that opens the sheet.
 */
export function useSimulatorScreen(simulator: SessionSimulator): () => void {
  return usePushedScreen({
    content: (): ReactElement => <SimulatorPage simulator={simulator} />,
    presentation: 'sheet',
    onExit: () => {
      if (simulator.status.control === 'person') simulator.onHandBack();
    },
  });
}
