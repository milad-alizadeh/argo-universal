import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { PlayMark } from './media-marks';

// The mark drawn at the centre of a media poster, saying a press plays it.
const meta = {
  title: 'Design System/Primitives/Content/MediaMarks',
  render: (): React.JSX.Element => (
    <View className="aspect-video h-30 items-center justify-center rounded-lg bg-muted">
      <PlayMark />
    </View>
  ),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const OverPoster: Story = {};
