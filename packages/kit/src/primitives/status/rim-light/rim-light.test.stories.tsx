import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { Profiler, useState } from 'react';
import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { expect, waitFor } from 'storybook/test';
import { renderCounter } from '#mocks/render-counts';
import { Text } from '#primitives/content/text';
import { RimLight } from './rim-light';

const meta = {
  title: 'Tests/Design System/Primitives/Status/RimLight',
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

function PressedCount(): ReactElement {
  const [count, setCount] = useState(0);

  return (
    <View className="h-28 w-80 rounded-sheet bg-card">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Under the light"
        className="h-full w-full items-center justify-center"
        onPress={() => setCount(count + 1)}
      >
        <Text>{`Pressed ${count}`}</Text>
      </Pressable>
      <RimLight tone="speech" accessibilityLabel="Lit" />
    </View>
  );
}

// The light is laid over the whole box and takes no touches: what is under it still gets the press.
export const LetsPressesThrough: Story = {
  render: () => <PressedCount />,
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('img', { name: 'Lit' })).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Under the light' }),
    );
    await expect(canvas.getByText('Pressed 1')).toBeVisible();
  },
};

const counter = renderCounter('rim-light');

// CanvasKit loads before the first canvas is drawn.
const drawsWithin = { timeout: 15_000 };

const level = makeMutable(0);

const levels = [0.2, 0.9, 0.4, 1, 0];

/*
 * The level arrives through a shared value and the light follows it on the UI thread, so a new level renders no
 * component: not the light and nothing above it.
 */
export const ALevelRendersNothing: Story = {
  render: () => (
    <Profiler id={counter.id} onRender={counter.onRender}>
      <View className="h-28 w-80 rounded-sheet bg-card">
        <RimLight tone="info" level={level} accessibilityLabel="Following" />
      </View>
    </Profiler>
  ),
  play: async ({ canvas, canvasElement }) => {
    await waitFor(
      () => expect(canvasElement.querySelector('canvas')).not.toBeNull(),
      drawsWithin,
    );

    const counts = await counter.during(
      canvas.getByRole('img', { name: 'Following' }),
      async () => {
        for (const next of levels) {
          level.set(next);
          await new Promise(requestAnimationFrame);
        }
      },
    );

    await expect(counts).toEqual({});
  },
};
