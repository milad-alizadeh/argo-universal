import { settleLayout, layoutWidths } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn } from 'storybook/test';
import { StoppedTurnCallout } from './stopped-turn-callout';
import {
  restartedCallout,
  stoppedCallout,
} from './stopped-turn-callout-fixtures';

const meta = {
  title: 'Tests/Sessions/StoppedTurnCallout',
  component: StoppedTurnCallout,
  args: { ...restartedCallout, onRetry: fn() },
} satisfies Meta<typeof StoppedTurnCallout>;

export default meta;

type Story = StoryObj<typeof meta>;

// Both widths draw it in place, never as a sheet over the Composer.
const retries = (width: number): Story => ({
  play: async ({ args, canvas, userEvent }) => {
    await settleLayout(width);
    await expect(canvas.getByRole('alert')).toBeVisible();
    await expect(
      canvas.getByText('The Server restarted during this Turn'),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
});

export const RetriesOnPhone = retries(layoutWidths.phone);

export const RetriesWide = retries(layoutWidths.wide);

export const RetriesStoppedTurn: Story = {
  args: stoppedCallout,
  play: async ({ args, canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await expect(canvas.getByRole('status')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};
