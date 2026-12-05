import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { expect, fn, screen } from 'storybook/test';
import type { SessionSimulator } from './simulator-types';
import { SimulatorView } from './simulator-view';
import {
  AppScreen,
  agentDriving,
  buildFailed,
  oneApp,
  metroFailed,
  personInControl,
  placeholderSkin,
  reconnectingLong,
  startingNative,
  liveMetroStopped,
  liveOpeningApp,
} from './simulator-view-fixtures';

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onShutdown: fn(),
  onTakeControl: fn(),
  onHandBack: fn(),
  onOpenTerminal: fn(),
  onReconnect: fn(),
  onRebuildNative: fn(),
  renderScreen: (): ReactElement => <AppScreen />,
} satisfies SessionSimulator;

const meta = {
  title: 'Tests/Sessions/SimulatorView',
  component: SimulatorView,
  args: { simulator },
} satisfies Meta<typeof SimulatorView>;

export default meta;

type Story = StoryObj<typeof meta>;

const screenTitle = 'Find quiet trails near you';

const deviceActionsLabel = 'Device actions';

export const ShowsOnlyTheCurrentStartupStage: Story = {
  args: { simulator: { ...simulator, status: startingNative } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Building native')).toBeVisible();
    await expect(canvas.queryByText('Booting device')).toBeNull();
    await expect(canvas.queryByText('Starting Metro')).toBeNull();
    await expect(canvas.queryByText('Loading JavaScript')).toBeNull();
  },
};

export const ShowsTheDeviceWhileTheAppOpens: Story = {
  args: { simulator: { ...simulator, status: liveOpeningApp } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(screenTitle)).toBeVisible();
    await expect(canvas.queryByRole('progressbar')).toBeNull();
  },
};

const startMetro = fn();

export const StartsMetroFromBelowTheLiveDevice: Story = {
  args: {
    simulator: {
      ...simulator,
      ...liveMetroStopped,
      metroRun: { ...liveMetroStopped.metroRun, onStart: startMetro },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const frame = canvas.getByLabelText('Checkout QA screen');
    const start = canvas.getByRole('button', { name: 'Start Run' });
    await expect(start.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      frame.getBoundingClientRect().bottom,
    );
    await userEvent.click(start);
    await expect(startMetro).toHaveBeenCalledTimes(1);
    await expect(canvas.getByText(screenTitle)).toBeVisible();
  },
};

export const NamesTheSimulatorModelAndIOSVersionInThePicker: Story = {
  play: async ({ canvas, userEvent }) => {
    const picker = canvas.getByRole('button', { name: /^Device$/u });
    const customTitle = 'Checkout QA · iPhone 17 Pro · iOS 27.2';

    await expect(picker).toHaveTextContent(customTitle);
    await userEvent.click(picker);

    const device = await screen.findByRole('menuitemradio', {
      name: 'iPhone 17 · iOS 27.1',
    });

    await settleOverlays(device);
    await expect(device).toBeVisible();
    await expect(
      screen.getByRole('menuitemradio', { name: customTitle, checked: true }),
    ).toBeVisible();
  },
};

export const TakesControlFromTheHeader: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Take control' }));
    await expect(args.simulator.onTakeControl).toHaveBeenCalledTimes(1);
    await expect(args.simulator.onHandBack).not.toHaveBeenCalled();
  },
};

export const HandsBackToTheAgent: Story = {
  args: {
    simulator: {
      ...simulator,
      status: { ...liveOpeningApp, control: personInControl.control },
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Take control' }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const handBack = await screen.findByRole('menuitem', {
      name: 'Hand back to Agent',
    });

    await settleOverlays(handBack);
    await userEvent.click(handBack);
    await expect(args.simulator.onHandBack).toHaveBeenCalledTimes(1);
  },
};

export const FailureOffersTheRunsTerminalOnceAndATry: Story = {
  args: { simulator: { ...simulator, status: metroFailed } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Open Terminal' }),
    );
    await expect(args.simulator.onOpenTerminal).toHaveBeenCalledWith('expo');

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.simulator.onPlay).toHaveBeenCalledTimes(1);
  },
};

export const RetriesOnlyAfterAWhile: Story = {
  args: { simulator: { ...simulator, status: reconnectingLong } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.simulator.onSelect).toHaveBeenCalledWith(
      agentDriving.selected,
    );
  },
};

export const ShutsTheDeviceDownFromItsOwnMenu: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const shutdown = await screen.findByRole('menuitem', {
      name: 'Shut down device',
    });

    await settleOverlays(shutdown);
    await userEvent.click(shutdown);
    await expect(args.simulator.onShutdown).toHaveBeenCalledWith(
      agentDriving.selected,
    );
    await expect(args.simulator.onSelect).not.toHaveBeenCalled();
  },
};

export const RunsTheOnlyAppWithoutAChooser: Story = {
  args: { simulator: { ...simulator, status: oneApp } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('radiogroup')).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Run' }));
    await expect(args.simulator.onPlay).toHaveBeenCalledTimes(1);
  },
};

export const RebuildsNativeFromTheDeviceMenu: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: deviceActionsLabel }),
    );

    const rebuild = await screen.findByRole('menuitem', {
      name: 'Rebuild native',
    });

    await settleOverlays(rebuild);
    await userEvent.click(rebuild);
    await expect(args.simulator.onRebuildNative).toHaveBeenCalledTimes(1);
  },
};

export const TryAgainAfterABuildFailureBuildsAgain: Story = {
  args: { simulator: { ...simulator, status: buildFailed } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.simulator.onRebuildNative).toHaveBeenCalledTimes(1);
    await expect(args.simulator.onPlay).not.toHaveBeenCalled();
  },
};

export const DrawsTheLiveScreenInsideTheSkinsScreen: Story = {
  args: { simulator: { ...simulator, skin: placeholderSkin } },
  play: async ({ canvas }) => {
    const frame = canvas.getByLabelText('Checkout QA screen');
    const content = canvas.getByText(screenTitle);
    const box = frame.getBoundingClientRect();
    const inner = content.getBoundingClientRect();
    const scale = box.width / placeholderSkin.width;
    const { screen: hole } = placeholderSkin;

    await expect(inner.left).toBeGreaterThanOrEqual(
      box.left + hole.x * scale - 1,
    );
    await expect(inner.right).toBeLessThanOrEqual(
      box.left + (hole.x + hole.width) * scale + 1,
    );
    await expect(inner.top).toBeGreaterThanOrEqual(
      box.top + hole.y * scale - 1,
    );
    await expect(inner.bottom).toBeLessThanOrEqual(
      box.top + (hole.y + hole.height) * scale + 1,
    );
  },
};
