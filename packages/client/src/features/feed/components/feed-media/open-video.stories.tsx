import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { storyClipUri } from './feed-media.mocks';
import { OpenVideo } from './open-video';

// An opened Feed video: the full-screen player on a phone, a dialog on the web. Only an opened video has a player.
const meta = {
  title: 'Feed/OpenVideo',
  component: OpenVideo,
  argTypes: {
    open: { control: 'boolean' },
    name: { control: 'text' },
    video: { control: false },
    onClose: { control: false },
  },
  args: {
    open: true,
    name: 'checkout-flow.mov',
    video: { kind: 'file', uri: storyClipUri },
    onClose: fn(),
  },
} satisfies Meta<typeof OpenVideo>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playing: Story = {};

// A paired Server's video still arriving on the Device.
export const Arriving: Story = { args: { video: { kind: 'file', uri: '' } } };
