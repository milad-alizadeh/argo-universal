import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { MediaBadge, PlayMark } from './media-marks';

// The marks drawn over a media poster: a play mark at its centre and a badge in its corner.
const meta = {
  title: 'Design System/Primitives/Content/MediaMarks',
  component: MediaBadge,
  argTypes: { text: { control: 'text' } },
  args: { text: '0:42' },
  render: (args): React.JSX.Element => (
    <View className="h-30 w-53 items-center justify-center rounded-lg bg-muted">
      <PlayMark />
      <MediaBadge {...args} />
    </View>
  ),
} satisfies Meta<typeof MediaBadge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OverPoster: Story = {};
