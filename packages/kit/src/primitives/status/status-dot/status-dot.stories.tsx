import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { kitArgTypes } from '#kit/kit-arg-types';
import { StatusDot } from './status-dot';
import {
  accentStatusDot,
  dangerStatusDot,
  doneStatusDot,
  infoStatusDot,
  mutedStatusDot,
  neutralStatusDot,
  progressStatusDot,
  pulsingStatusDot,
  startedProgressStatusDot,
  successStatusDot,
  warningStatusDot,
} from './status-dot-fixtures';

const meta = {
  title: 'Design System/Primitives/Status/StatusDot',
  component: StatusDot,
  argTypes: kitArgTypes('StatusDot'),
  tags: ['third-party'],
  // A centred row keeps the dot at its own size, as it sits beside a row's text.
  decorators: [
    (Story): React.JSX.Element => (
      <View className="flex-row items-center">
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof StatusDot>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Neutral: Story = { args: neutralStatusDot };

export const Muted: Story = { args: mutedStatusDot };

export const Accent: Story = { args: accentStatusDot };

export const Info: Story = { args: infoStatusDot };

export const Success: Story = { args: successStatusDot };

export const Warning: Story = { args: warningStatusDot };

export const Danger: Story = { args: dangerStatusDot };

export const Done: Story = { args: doneStatusDot };

// The render gate draws a blinking dot as a still one, so this pulses the small warning dot the Simulator notice bar shows.
export const Pulsing: Story = { args: pulsingStatusDot };

// A share of work done: the dot grows into a ring that fills like a pie.
export const Progress: Story = { args: progressStatusDot };

// Nothing done yet: the empty ring.
export const NothingDone: Story = { args: startedProgressStatusDot };
