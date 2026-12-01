import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { VideoThumbnail } from './video-thumbnail';
import {
  hosted,
  hour,
  landscape,
  nameOnly,
  portrait,
  square,
} from './video-thumbnail-fixtures';

// A video in the Feed: its poster, a play mark and its length. A press opens the full-screen player.
const meta = {
  title: 'Feed/VideoThumbnail',
  component: VideoThumbnail,
  argTypes: {
    name: { control: 'text' },
    poster: { control: 'text' },
    durationSeconds: { control: 'number' },
    orientation: {
      control: 'radio',
      options: ['landscape', 'portrait', 'square'],
    },
    caption: { control: 'text' },
    onPress: { control: false },
  },
  args: { ...landscape, onPress: fn() },
} satisfies Meta<typeof VideoThumbnail>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Landscape: Story = { args: landscape };

// A phone's screen recording stands tall, at the same height as every other poster.
export const Portrait: Story = { args: portrait };

export const Square: Story = { args: square };

export const HourLong: Story = { args: hour };

// No poster could be made: the name stands in its place.
export const NameOnly: Story = { args: nameOnly };

// A video site's link: the poster and title come from the Server's link preview, the site under it.
export const Hosted: Story = { args: hosted };

// A file the Server will not read keeps its place, with no play mark, and does not open.
export const Unplayable: Story = { args: { ...nameOnly, onPress: undefined } };
