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
      <View className="h-160 w-full">
        <Story />
      </View>
    ),
  ],
  args: modifiedImage,
} satisfies Meta<typeof ChangesFiles>;

export default meta;

type Story = StoryObj<typeof meta>;

const statusRow = 'changes-status-row';

const unavailablePreview = 'Unavailable';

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

// A modified image draws both sides in place of the binary row: side by side on a wide window.
export const SideBySideWhenWide: Story = {
  play: async () => {
    await settleLayout(1280);
    const { old, current } = await sideBoxes();

    await expect(screen.queryByTestId(statusRow)).toBeNull();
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

// An image the Server would not read keeps the binary row and identifies the unavailable sides.
export const UnreadableKeepsBinaryRow: Story = {
  args: unreadableImage,
  play: async () => {
    await expect(await screen.findByTestId(statusRow)).toBeVisible();
    await sideImages();
    await expect(screen.getAllByText(unavailablePreview)).toHaveLength(2);
  },
};

// A modified image missing one side still labels both sides.
export const HalfReadKeepsBinaryRow: Story = {
  args: halfReadImage,
  play: async () => {
    await expect(await screen.findByTestId(statusRow)).toBeVisible();
    await expect(await screen.findByText(unavailablePreview)).toBeVisible();
  },
};

// A preview the Device cannot decode uses the shared error state.
export const UndecodableShowsUnavailable: Story = {
  args: undecodableImage,
  play: async () => {
    await waitFor(() =>
      expect(screen.getAllByText(unavailablePreview)).toHaveLength(2),
    );
    await expect(screen.getByTestId(statusRow)).toBeVisible();
  },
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
    await expect(screen.queryByTestId('changes-image-row')).toBeNull();
    await expect(
      screen.getByRole('radio', { name: 'Show lines' }),
    ).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(screen.getByRole('radio', { name: 'Show image' }));

    await expect((await sideImages())[1]).toBeVisible();
  },
};
