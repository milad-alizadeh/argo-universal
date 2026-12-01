import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { RimLight } from './rim-light';
import { coolRim, restingRim, steadyRim, warmRim } from './rim-light-fixtures';

const meta = {
  title: 'Design System/Primitives/Status/RimLight',
  component: RimLight,
  // The light is laid over a box, so each story gives it a card to run round.
  decorators: [
    (Story): React.JSX.Element => (
      <View className="m-6 h-28 w-80 rounded-sheet bg-card">
        <Story />
      </View>
    ),
  ],
  // App-only for now, so no Contracts schema to read the prop domain from.
  argTypes: {
    tone: {
      control: 'select',
      options: ['speech', 'info', 'warning', 'danger'],
    },
    travels: { control: 'boolean' },
    direction: {
      control: 'select',
      options: ['clockwise', 'counterclockwise'],
    },
    level: { control: false },
    corners: { control: 'select', options: ['sheet', 'container'] },
    accessibilityLabel: { control: 'text' },
  },
  args: restingRim,
} satisfies Meta<typeof RimLight>;

export default meta;

type Story = StoryObj<typeof meta>;

// No light: a hairline, and nothing animating.
export const Resting: Story = {};

// A warm point going clockwise, with its tail and a faint wash.
export const Warm: Story = { args: warmRim };

// A cool point going the other way.
export const Cool: Story = { args: coolRim };

// One steady colour all the way round. Reduce Motion draws every light this way.
export const Steady: Story = { args: steadyRim };
