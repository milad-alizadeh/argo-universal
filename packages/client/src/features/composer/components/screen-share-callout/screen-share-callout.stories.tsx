import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { fn } from 'storybook/test';
import { ScreenShareCallout } from './screen-share-callout';

const meta = {
  title: 'Composer/ScreenShareCallout',
  component: ScreenShareCallout,
  argTypes: { onStop: { control: false } },
  args: { onStop: fn() },
} satisfies Meta<typeof ScreenShareCallout>;

export default meta;

type Story = StoryObj<typeof meta>;

// This Device shares its screen with the Session: the words and Stop.
export const Sharing: Story = {};
