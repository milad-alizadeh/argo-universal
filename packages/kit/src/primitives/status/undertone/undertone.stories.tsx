import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { Undertone } from './undertone';
import {
  breathingUndertone,
  infoUndertone,
  quietUndertone,
  restingUndertone,
  speechUndertone,
} from './undertone-fixtures';

const meta = {
  title: 'Design System/Primitives/Status/Undertone',
  component: Undertone,
  // The light lies under a surface, so each story gives it a card to lie under, with room around it.
  decorators: [
    (Story): React.JSX.Element => (
      <View className="w-full bg-content px-4 pt-10 pb-16">
        <View className="w-full">
          <Story />
          <View className="h-24 rounded-sheet border border-border bg-card" />
        </View>
      </View>
    ),
  ],
  // App-only for now, so no Contracts schema to read the prop domain from.
  argTypes: {
    light: { control: 'object' },
    level: { control: false },
    wide: { control: 'boolean' },
  },
  args: restingUndertone,
} satisfies Meta<typeof Undertone>;

export default meta;

type Story = StoryObj<typeof meta>;

// No light at all.
export const Resting: Story = {};

// Orange under the trailing end, at a loud moment.
export const Speech: Story = { args: speechUndertone };

// Blue under the leading end, at a loud moment.
export const Info: Story = { args: infoUndertone };

// A faint blue in the middle that breathes about once every three seconds.
export const Breathing: Story = { args: breathingUndertone };

// A trace of orange and no core.
export const Quiet: Story = { args: quietUndertone };
