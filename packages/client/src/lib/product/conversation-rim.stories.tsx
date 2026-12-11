import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { ConversationRim } from './conversation-rim.web';

// A steady voice, so the rim's waves stand still enough to compare.
const speaking = (): number => 0.5;

const meta = {
  title: 'Design System/Patterns/ConversationRim',
  component: ConversationRim,
  parameters: { screenPreview: true },
  // The rim draws around its parent's edges, as it does around the window.
  decorators: [
    (Story): ReactElement => (
      <View className="relative flex-1 bg-content">
        <Story />
      </View>
    ),
  ],
  argTypes: { level: { control: false } },
  args: { level: speaking, focused: true },
} satisfies Meta<typeof ConversationRim>;

export default meta;

type Story = StoryObj<typeof meta>;

// A live Conversation: the rim's own colours.
export const Live: Story = {};

// The microphone is muted: the rim turns the theme's deep red.
export const Muted: Story = { args: { muted: true } };
