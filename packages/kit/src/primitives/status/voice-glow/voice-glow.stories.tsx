import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { VoiceGlow } from './voice-glow';
import { resting, silent, speaking } from './voice-glow-fixtures';
import { VoiceGlowHosts } from './voice-glow-hosts.mocks';

// Each state uses the frosted Composer. Native drawings need a Conversation to show live speech.
const meta = {
  title: 'Design System/Primitives/Status/VoiceGlow',
  component: VoiceGlow,
  render: (args): React.JSX.Element => <VoiceGlowHosts {...args} />,
  args: { children: null },
  // VoiceGlow has no Contracts schema, so its own props type gives the domain.
  argTypes: {
    active: { control: 'boolean' },
    level: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof VoiceGlow>;

export default meta;

type Story = StoryObj<typeof meta>;

// No Conversation: the Composer as it ships, with no glow.
export const Resting: Story = { args: resting };

// A held level shows the web glow at one height. On phones the active Conversation supplies the level.
export const Speaking: Story = { args: speaking };

// A Conversation with no voice: voice-glow's soft breathing along the bottom edge.
export const Silent: Story = { args: silent };
