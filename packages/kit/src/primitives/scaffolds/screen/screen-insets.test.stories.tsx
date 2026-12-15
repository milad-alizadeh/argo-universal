import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn } from 'storybook/test';
import { ScreenScrollContext } from '#kit/screen-scroll';
import { Button } from '#primitives/actions/button';
import { FieldGroup } from '#primitives/fields/field-group';
import { Stack } from '#primitives/layout/stack';
import { Screen } from './screen';

const meta = {
  title: 'Tests/Design System/Primitives/Scaffolds/Screen/Insets',
  component: Screen,
  beforeEach: (): void => {
    claim.mockClear();
  },
} satisfies Meta<typeof Screen>;

export default meta;

type Story = StoryObj<typeof meta>;

const form = (
  <FieldGroup>
    <FieldGroup.Section>
      <FieldGroup.Value title="Calendar" value="Not asked yet" />
    </FieldGroup.Section>
  </FieldGroup>
);

// Stand in for the native stack's automatic inset handling in the web preview.
const claim = fn(() => fn());

export const WholePageForm: Story = {
  args: {
    title: 'Apple Calendar',
    children: <ScreenScrollContext value={claim}>{form}</ScreenScrollContext>,
  },
  play: async ({ canvas }) => {
    await canvas.findByText('Calendar');
    await expect(claim).toHaveBeenCalled();
  },
};

function formWithButton(width: 'content' | 'full'): Story {
  return {
    args: {
      width,
      title: 'Apple Calendar',
      children: (
        <ScreenScrollContext value={claim}>
          <Stack direction="column" gap={3}>
            {form}
            <Button label="Connect" onPress={fn()} />
          </Stack>
        </ScreenScrollContext>
      ),
    },
    play: async ({ canvas }) => {
      await canvas.findByText('Calendar');
      await canvas.findByRole('button', { name: 'Connect' });
      await expect(claim).not.toHaveBeenCalled();
    },
  };
}

export const FormWithButton = formWithButton('content');

export const FullWidthFormWithButton = formWithButton('full');
