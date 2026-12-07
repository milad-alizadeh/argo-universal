import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn } from 'storybook/test';
import { runActions } from '../session-run-inspector-fixtures';
import {
  leasedSimulator,
  poolLeases,
} from '../session-simulator-fixtures';
import sections, {
  AllSections,
  Simulators,
} from './session-sections.stories';

const meta = {
  title: 'Tests/Screens/Sessions/Session/Sections/Simulators',
  parameters: sections.parameters,
  render: sections.component,
  args: sections.args,
} satisfies Meta<typeof sections.component>;

export default meta;

type Story = StoryObj<typeof meta>;

const leasedDevice = 'Argo Pool 1';

// The row opens the device it names where the App opens the Simulator; it is already open, so nothing switches.
export const OpensTheOpenDevice = {
  ...Simulators,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    await userEvent.click(
      await canvas.findByRole('button', { name: new RegExp(leasedDevice) }),
    );

    await expect(args.content.simulator?.onShow).toHaveBeenCalledOnce();
    await expect(args.content.simulator?.onSelect).not.toHaveBeenCalled();
  },
} satisfies Story;

// With another device in the view, the row switches the view to the lent device before showing it.
export const SwitchesToTheLentDevice = {
  args: {
    content: {
      runs: runActions,
      simulator: {
        ...leasedSimulator,
        status: { ...poolLeases, selected: 'argo-pool-2' },
        onSelect: fn(),
        onShow: fn(),
      },
    },
  },
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ args, canvas, userEvent }): Promise<void> => {
    await userEvent.click(
      await canvas.findByRole('button', { name: new RegExp(leasedDevice) }),
    );

    await expect(args.content.simulator?.onSelect).toHaveBeenCalledWith(
      'argo-pool-1',
    );
    await expect(args.content.simulator?.onShow).toHaveBeenCalledOnce();
  },
} satisfies Story;

// No Simulator open, no card, as the other cards do with nothing to show.
export const NoCardWithoutASimulator = {
  ...AllSections,
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ canvas }): Promise<void> => {
    await expect(await canvas.findByText('Agents')).toBeVisible();
    await expect(canvas.queryByText('Simulators')).not.toBeInTheDocument();
  },
} satisfies Story;
