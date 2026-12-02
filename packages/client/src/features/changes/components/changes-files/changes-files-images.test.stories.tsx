import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { ChangesFiles } from './changes-files';
import {
  halfReadImage,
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

// The two sides of the drawn image row, old first.
type Boxes = { old: DOMRect; current: DOMRect };

async function sideImages(): Promise<[HTMLElement, HTMLElement]> {
  const row = await screen.findByTestId('changes-image-row');
  const [old, current] = within(row).getAllByTestId('changes-image-side');

  if (!old || !current) throw new Error('Missing image side');

  return [old, current];
}

async function sideBoxes(): Promise<Boxes> {
  const [old, current] = await sideImages();

  return {
    old: old.getBoundingClientRect(),
    current: current.getBoundingClientRect(),
  };
}

const imageRow = (): HTMLElement | null =>
  screen.queryByTestId('changes-image-row');

// Today's row for a file with nothing drawn, in place of the images.
async function expectStatusRow(): Promise<void> {
  await expect(await screen.findByTestId('changes-status-row')).toBeVisible();
  await waitFor(() => expect(imageRow()).toBeNull());
}

// A modified image draws both sides in place of the binary row: side by side on a wide window.
export const SideBySideWhenWide: Story = {
  play: async () => {
    await settleLayout(1280);
    const { old, current } = await sideBoxes();

    await expect(screen.queryByTestId('changes-status-row')).toBeNull();
    await expect(old.right).toBeLessThanOrEqual(current.left);
    await expect(Math.abs(old.top - current.top)).toBeLessThan(1);
  },
};

// On a phone the old side sits above the new, each as wide as the row.
export const StackedOnPhone: Story = {
  play: async () => {
    await settleLayout(390);
    const { old, current } = await sideBoxes();

    await expect(old.bottom).toBeLessThanOrEqual(current.top);
    await expect(Math.abs(old.width - current.width)).toBeLessThan(1);
  },
};

// An image the Server would not read keeps the binary row, with no image drawn.
export const UnreadableKeepsBinaryRow: Story = {
  args: unreadableImage,
  play: expectStatusRow,
};

// A modified image missing one side keeps the binary row rather than read as added.
export const HalfReadKeepsBinaryRow: Story = {
  args: halfReadImage,
  play: expectStatusRow,
};

// An image the Device cannot decode falls back to the binary row.
export const UndecodableFallsBack: Story = {
  args: undecodableImage,
  play: expectStatusRow,
};

// An SVG starts drawn; its header switches to its lines and back.
export const SvgSwitchesToLines: Story = {
  args: svgImage,
  play: async () => {
    await settleLayout(1280);
    await sideImages();
    await expect(screen.queryAllByTestId('diff-line')).toHaveLength(0);

    await userEvent.click(screen.getByRole('radio', { name: 'Show lines' }));

    await waitFor(() =>
      expect(screen.queryAllByTestId('diff-line').length).toBeGreaterThan(0),
    );
    await expect(imageRow()).toBeNull();
    await expect(screen.getByRole('radio', { name: 'Show lines' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Show image' }));

    await expect((await sideImages())[1]).toBeVisible();
  },
};
