import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { expect, fn, screen } from 'storybook/test';
import { workbenchRuns } from '../../../../mocks/run-configurations';
import type { SessionSimulator } from '#features/sessions';
import { agentDriving } from './session-simulator-fixtures';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onSelect: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  renderScreen: () => null,
} satisfies SessionSimulator;

const runs = {
  runs: workbenchRuns,
  onStart: fn(),
  onStop: fn(),
  onRestart: fn(),
  renderTerminal: (): ReactElement => <div>terminal</div>,
};

type Props = { simulator?: SessionSimulator };

const meta = {
  title: 'Tests/Screens/Sessions/Session/HeaderSimulator',
  parameters: { screenPreview: true },
  decorators: [withStack()],
  beforeEach: (): Promise<void> => settleLayout(2560),
  render: ({ simulator: shown }: Props): ReactElement => (
    <FramedSessionPreview
      state="open"
      {...idleSession}
      runs={runs}
      simulator={shown}
    />
  ),
  args: { simulator },
} satisfies Meta<Props>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ShowsAndHidesTheSimulatorBesideTheTerminal: Story = {
  play: async ({ canvas, userEvent }) => {
    const show = await canvas.findByRole('button', { name: 'Show Simulator' });
    await userEvent.click(show);

    await expect(
      await canvas.findByRole('button', { name: 'Device' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Hide Simulator' }),
    ).toBeVisible();

    // Only one of the two is lit: showing the Terminal replaces the Simulator.
    await userEvent.click(canvas.getByRole('button', { name: 'Terminal' }));
    const web = await screen.findByRole('menuitem', { name: 'web' });

    await settleOverlays(web);
    await userEvent.click(web);
    await expect(
      await canvas.findByRole('button', { name: 'Show Simulator' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Hide Terminal' }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Show Simulator' }));
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Hide Simulator' }),
    );
    await expect(
      canvas.queryByRole('button', { name: 'Device' }),
    ).toBeNull();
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
    await expect(await canvas.findByRole('button', { name: 'Terminal' })).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: /Simulator$/ }),
    ).toBeNull();
  },
};
