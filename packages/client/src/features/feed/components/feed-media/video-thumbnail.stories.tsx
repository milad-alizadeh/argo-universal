import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { VideoThumbnail } from './video-thumbnail';
import {
  firstFrame,
  hosted,
  nameOnly,
  ready,
} from './video-thumbnail-fixtures';

// A video in the Feed: its poster and a play mark. A press opens the full-screen player.
const meta = {
  title: 'Feed/VideoThumbnail',
  component: VideoThumbnail,
  argTypes: {
    name: { control: 'text' },
    poster: { control: 'text' },
    caption: { control: 'text' },
    onPress: { control: false },
  },
  args: { ...ready, onPress: fn() },
} satisfies Meta<typeof VideoThumbnail>;

export default meta;

type Story = StoryObj<typeof meta>;

// The poster has arrived.
export const Ready: Story = { args: ready };

// No poster could be made: the name stands in its place.
export const NameOnly: Story = { args: nameOnly };

// The Server made no poster, so the video's first frame stands in for one.
export const FirstFrame: Story = { args: firstFrame };

// A video site's link: the poster and title come from the site's oEmbed through the Server, the site under it.
export const Hosted: Story = { args: hosted };

// A file the Server will not read keeps its place, with no play mark, and does not open.
export const Unplayable: Story = { args: { ...nameOnly, onPress: undefined } };
