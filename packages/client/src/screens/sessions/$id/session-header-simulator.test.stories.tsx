import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { expect, fn, screen, waitFor } from 'storybook/test';
import type { SessionSimulator } from '#features/sessions';
import { workbenchRuns } from '../../../../mocks/run-configurations';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';
import { agentDriving } from './session-simulator-fixtures';

const terminalIcon = 'Terminal';

const showSimulator = 'Show Simulator';

const hideSimulator = 'Hide Simulator';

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

const runs = {
  runs: workbenchRuns,
  onStart: fn(),
  onStop: fn(),
  onRestart: fn(),
  renderTerminal: (): ReactElement => <div>terminal</div>,
};

type Props = { simulator?: SessionSimulator; onShowSimulator?: () => void };

const meta = {
  title: 'Tests/Screens/Sessions/Session/HeaderSimulator',
  parameters: { screenPreview: true },
  decorators: [withStack()],
  beforeEach: (): Promise<void> => settleLayout(2560),
  render: ({ simulator: shown, onShowSimulator }: Props): ReactElement => (
    <FramedSessionPreview
      state="open"
      {...idleSession}
      runs={runs}
      simulator={shown}
      onShowSimulator={onShowSimulator}
    />
  ),
  args: { simulator },
} satisfies Meta<Props>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ShowsAndHidesTheSimulatorBesideTheTerminal: Story = {
  play: async ({ canvas, userEvent }) => {
    const show = await canvas.findByRole('button', { name: showSimulator });
    await userEvent.click(show);

    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Device' })).toBeVisible(),
    );
    await expect(
      canvas.getByRole('button', { name: hideSimulator }),
    ).toBeVisible();

    // Only one of the two is lit: showing the Terminal replaces the Simulator.
    await userEvent.click(canvas.getByRole('button', { name: terminalIcon }));
    const web = await screen.findByRole('menuitem', { name: 'web' });

    await settleOverlays(web);
    await userEvent.click(web);
    await expect(
      await canvas.findByRole('button', { name: showSimulator }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Hide Terminal' }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: showSimulator }));
    await userEvent.click(
      await canvas.findByRole('button', { name: hideSimulator }),
    );
    await expect(canvas.queryByRole('button', { name: 'Device' })).toBeNull();
  },
};

export const OmitsTheToggleWhenNoRunCanUseASimulator: Story = {
  args: {
    simulator: {
      ...simulator,
      status: { ...agentDriving, available: false },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('button', { name: terminalIcon }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: /Simulator$/ }),
    ).toBeNull();
  },
};

// A phone's header has no Simulator or Terminal icon: both are in the Workbench sheet, which its own icon opens.
export const PhoneHeaderOffersTheWorkbenchInstead: Story = {
  args: { onShowSimulator: fn() },
  beforeEach: (): Promise<void> => settleLayout(390),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole('button', { name: 'Workbench' }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: /Simulator$/ }),
    ).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: terminalIcon }),
    ).toBeNull();
  },
};
