import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import { ChangesFiles } from './changes-files';
import {
  modifiedImage,
  svgImage,
  undecodableImage,
  unreadableImage,
} from './changes-files-fixtures';

const meta = {
  title: 'Tests/Changes/ChangesFiles/Images',
  component: ChangesFiles,
  tags: ['!autodocs'],
  globals: { mode: 'light' },
  decorators: [
    (Story): React.JSX.Element => (
      <View className="h-[40rem] w-full">
        <Story />
      </View>
    ),
  ],
  args: modifiedImage,
} satisfies Meta<typeof ChangesFiles>;

export default meta;

type Story = StoryObj<typeof meta>;

const binaryRow = "Binary file, can't be previewed";

const sideImage = (label: string): Promise<HTMLElement> =>
  screen.findByLabelText(`${label} image`);

const box = (element: HTMLElement): DOMRect => element.getBoundingClientRect();

// A modified image draws both sides in place of the binary row: side by side on a wide window.
export const SideBySideWhenWide: Story = {
  play: async () => {
    await settleLayout(1280);
    const old = box(await sideImage('main'));
    const current = box(await sideImage('Checkout'));

    await expect(screen.queryByText(binaryRow)).toBeNull();
    await expect(old.right).toBeLessThanOrEqual(current.left);
    await expect(Math.abs(old.top - current.top)).toBeLessThan(1);
  },
};

// On a phone the old side sits above the new, each as wide as the row.
export const StackedOnPhone: Story = {
  play: async () => {
    await settleLayout(390);
    const old = box(await sideImage('main'));
    const current = box(await sideImage('Checkout'));

    await expect(old.bottom).toBeLessThanOrEqual(current.top);
    await expect(Math.abs(old.width - current.width)).toBeLessThan(1);
  },
};

// An image the Server would not read keeps the binary row, with no image drawn.
export const UnreadableKeepsBinaryRow: Story = {
  args: unreadableImage,
  play: async () => {
    await expect(await screen.findByText(binaryRow)).toBeVisible();
    await expect(screen.queryByLabelText(/ image$/)).toBeNull();
  },
};

// An image the Device cannot decode falls back to the binary row.
export const UndecodableFallsBack: Story = {
  args: undecodableImage,
  play: async () => {
    await expect(await screen.findByText(binaryRow)).toBeVisible();
    await waitFor(() => expect(screen.queryByLabelText(/ image$/)).toBeNull());
  },
};

// An SVG starts drawn; its header switches to its lines and back.
export const SvgSwitchesToLines: Story = {
  args: svgImage,
  play: async () => {
    await settleLayout(1280);
    await sideImage('Last commit');
    await expect(screen.queryAllByTestId('diff-line')).toHaveLength(0);

    await userEvent.click(screen.getByRole('radio', { name: 'Show lines' }));

    await waitFor(() =>
      expect(screen.queryAllByTestId('diff-line').length).toBeGreaterThan(0),
    );
    await expect(screen.queryByLabelText('Checkout image')).toBeNull();
    await expect(screen.getByRole('radio', { name: 'Show lines' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Show image' }));

    await expect(await sideImage('Checkout')).toBeVisible();
  },
};
