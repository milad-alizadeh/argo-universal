import type { StoryObj } from '@storybook/react-native-web-vite';
import { expect, within } from 'storybook/test';
import { phoneContext } from './context-control-fixtures';
import controlMeta from './context-control.stories';
import { contextRingId } from './context-ring';

const meta = { ...controlMeta, title: 'Tests/Composer/ContextControl' };

export default meta;

type Story = StoryObj<typeof meta>;

// A box's four edges, rounded to whole points: two boxes with the same edges are one circle, not one inside another.
const edgesOf = (element: Element): number[] => {
  const { left, top, right, bottom } = element.getBoundingClientRect();

  return [left, top, right, bottom].map(Math.round);
};

/*
 * A phone's button is one circle. It holds a single ring, and the ring's box is the box of the circle it is drawn in:
 * were the ring a mark inside the button, its box would be smaller and the button's own edge would be a second circle.
 */
export const ThePhoneButtonIsOneRing: Story = {
  args: phoneContext,
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Context window' });
    const rings = within(button).getAllByTestId(contextRingId);

    await expect(rings).toHaveLength(1);

    const [ring] = rings;
    const circle = ring?.parentElement;

    if (!ring || !circle) throw new Error('The ring has no circle round it');

    await expect(edgesOf(ring)).toEqual(edgesOf(circle));
    await expect(within(circle).queryAllByRole('img')).toHaveLength(0);
  },
};
