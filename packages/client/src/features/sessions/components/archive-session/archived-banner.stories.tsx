import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { ArchivedBanner } from './archived-banner';

const meta = {
  title: 'Sessions/ArchivedBanner',
  component: ArchivedBanner,
  argTypes: {
    restoring: {
      control: 'boolean',
      description: 'The Checkout is being put back, and Unarchive waits.',
    },
    onUnarchive: { control: false },
  },
  args: {
    restoring: false,
    onUnarchive: action('unarchive Session'),
  },
} satisfies Meta<typeof ArchivedBanner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Restoring: Story = { args: { restoring: true } };
