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
  chooseApp,
  metroFailed,
  personInControl,
  reconnectingLong,
} from './simulator-view-fixtures';

const simulator = {
  status: agentDriving,
  onOpen: fn(),
  onSelect: fn(),
  onPlay: fn(),
  onChoose: fn(),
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

export const TakesControlThenHandsBack: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Take control' }));
    await expect(args.simulator.onTakeControl).toHaveBeenCalledTimes(1);
    await expect(args.simulator.onHandBack).not.toHaveBeenCalled();
  },
};

export const HandsBackToTheAgent: Story = {
  args: { simulator: { ...simulator, status: personInControl } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.queryByRole('button', { name: 'Take control' }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Hand back to Agent' }),
    );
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
      canvas.getByRole('button', { name: 'Device actions' }),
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

export const RunsTheAppThatWasPicked: Story = {
  args: { simulator: { ...simulator, status: chooseApp } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'ios script' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Run' }));
    await expect(args.simulator.onChoose).toHaveBeenCalledWith('script:ios');
  },
};

export const RunsTheFirstAppWhenNothingIsPicked: Story = {
  args: { simulator: { ...simulator, status: chooseApp } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Run' }));
    await expect(args.simulator.onChoose).toHaveBeenCalledWith('run:mobile');
  },
};

export const RebuildsNativeFromTheDeviceMenu: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Device actions' }),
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
