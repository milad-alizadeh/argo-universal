import { settleLayout, layoutWidths } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn } from 'storybook/test';
import { ScreenShareCallout } from './screen-share-callout';

const meta = {
  title: 'Tests/Sessions/ScreenShareCallout',
  component: ScreenShareCallout,
  args: { onStop: fn() },
} satisfies Meta<typeof ScreenShareCallout>;

export default meta;

type Story = StoryObj<typeof meta>;

// Both widths draw it in place with its Stop, which ends the share.
const stops = (width: number): Story => ({
  play: async ({ args, canvas, userEvent }) => {
    await settleLayout(width);
    await expect(canvas.getByRole('status')).toBeVisible();
    await expect(canvas.getByText('Sharing your screen')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Stop' }));
    await expect(args.onStop).toHaveBeenCalledOnce();
  },
});

export const StopsOnPhone = stops(layoutWidths.phone);

export const StopsWide = stops(layoutWidths.wide);
