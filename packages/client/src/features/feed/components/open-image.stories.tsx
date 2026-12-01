import type { ImageContent } from '@repo/contracts';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import {
  recordedUserMessage,
  redSquareDataUrl,
} from '../../../lib/product/feed-message.mocks';
import { OpenImage } from './open-image';

const recordedImage = recordedUserMessage(
  'agent-1',
  'image-prompt',
).content.find((block): block is ImageContent => block.type === 'image');

if (!recordedImage)
  throw new Error('Recorded catalog needs an image in the image prompt');

// An opened Feed image: a centred dialog on the web, the full-screen lightbox on a phone.
const meta = {
  title: 'Feed/OpenImage',
  component: OpenImage,
  argTypes: {
    open: { control: 'boolean' },
    uri: { control: 'text' },
    label: { control: 'text' },
    size: { control: false },
    onOpenChange: { control: false },
  },
  args: {
    label: 'screenshot.png',
    size: recordedImage.blob,
    uri: redSquareDataUrl,
    open: true,
    onOpenChange: fn(),
  },
} satisfies Meta<typeof OpenImage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};
