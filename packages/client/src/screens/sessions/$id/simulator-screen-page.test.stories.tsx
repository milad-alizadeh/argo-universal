import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useNavigationState } from 'expo-router/react-navigation';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { expect, fn, screen, waitFor } from 'storybook/test';
import type { SessionSimulator } from '#features/sessions';
import { agentDriving, poolLeases } from './session-simulator-fixtures';
import { useSimulatorScreen } from './simulator-screen-page';

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onStart: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onType: fn(),
  onHome: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  renderScreen: (): null => null,
} satisfies SessionSimulator;

// The Session page's stand-in: the Simulator icon's press, and how deep the stack is.
function Opener({ held }: { held: SessionSimulator }): ReactElement {
  const open = useSimulatorScreen(held);
  const depth = useNavigationState((state) => state.routes.length);

  return (
    <>
      <Text>{`stack depth ${depth}`}</Text>
      <Button label="Show Simulator" onPress={open} />
    </>
  );
}

const showSimulator = { name: 'Show Simulator' };

const stackDepthOne = 'stack depth 1';

const takeControl = { name: 'Take control' };

const closeSheet = { name: 'Close' };

const personInControl = { ...agentDriving, control: 'person' } as const;

type Props = { held: SessionSimulator };

const meta = {
  title: 'Tests/Screens/Sessions/Session/SimulatorScreenPage',
  parameters: { screenPreview: true },
  decorators: [withStack()],
  beforeEach: (): Promise<void> => settleLayout(390),
  render: ({ held }: Props): ReactElement => <Opener held={held} />,
  args: { held: simulator },
} satisfies Meta<Props>;

export default meta;

type Story = StoryObj<typeof meta>;

// The sheet adds an entry above the Session page, and its header's Close takes it away: no replace.
export const OpensAnEntryAndCloseTakesItAway: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(stackDepthOne)).toBeVisible();

    await userEvent.click(canvas.getByRole('button', showSimulator));
    await waitFor(() =>
      expect(canvas.getByRole('button', takeControl)).toBeVisible(),
    );
    // The Session page is still in the stack under the Simulator.
    await expect(canvas.getByText('stack depth 2')).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', closeSheet));
    await expect(await canvas.findByText(stackDepthOne)).toBeVisible();
    await expect(canvas.getByRole('button', showSimulator)).toBeVisible();
  },
};

/*
 * Leaving hands input back to the Agent when the person held it, and not when the Agent drove. While the person drives,
 * the header is hidden and Close is the driving menu's.
 */
export const CloseHandsInputBackOnlyWhenThePersonHeldIt: Story = {
  args: { held: { ...simulator, status: personInControl } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', showSimulator));
    await expect(canvas.queryByRole('button', closeSheet)).toBeNull();
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Simulator actions' }),
    );

    const close = await screen.findByRole('menuitem', closeSheet);

    await settleOverlays(close);
    await userEvent.click(close);
    await waitFor(() => expect(args.held.onHandBack).toHaveBeenCalledTimes(1));
  },
};

export const CloseLeavesAnAgentDrivenSimulatorAlone: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', showSimulator));
    await userEvent.click(await canvas.findByRole('button', closeSheet));
    await expect(await canvas.findByText(stackDepthOne)).toBeVisible();
    await expect(args.held.onHandBack).not.toHaveBeenCalled();
  },
};

const heldHere = 'Fix onboarding dots';

// The header's title opens the device menu with the open device checked, and picking another row opens that device.
export const SwitchesDeviceFromTheHeaderTitle: Story = {
  args: { held: { ...simulator, status: poolLeases } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', showSimulator));
    await userEvent.click(
      await canvas.findByRole('button', { name: heldHere }),
    );

    const checked = await screen.findByRole('menuitemradio', {
      checked: true,
    });

    // The row keeps a second line under its title.
    await expect(checked).toHaveTextContent(heldHere);
    await expect(checked.textContent?.length).toBeGreaterThan(heldHere.length);

    const spare = screen.getByRole('menuitemradio', { name: /Argo Pool 3/u });

    await settleOverlays(spare);
    await userEvent.click(spare);
    await expect(args.held.onSelect).toHaveBeenCalledWith('argo-pool-3');
  },
};
