import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { within } from 'storybook/test';
import { UsageControl } from './usage-control';
import { account, anotherAccount } from './usage-control-fixtures';

const meta = {
  title: 'Composer/UsageControl',
  component: UsageControl,
  // The control sits at the foot of the Composer, and its detail opens above it.
  decorators: [
    (Story): ReactElement => (
      <View className="h-96 justify-end">
        <Story />
      </View>
    ),
  ],
  args: account,
  argTypes: {
    usage: { control: false },
    disabled: { control: 'boolean' },
    // The desktop trigger names the control; a phone draws the icon alone.
    wide: { control: 'boolean' },
  },
} satisfies Meta<typeof UsageControl>;

export default meta;

type Story = StoryObj<typeof meta>;

// The closed control draws the same either way, so each story opens the detail.
const openUsage: Story['play'] = async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Usage' }));
};

// The limits name the Agent account they count against, and Manage stays closed.
export const Account: Story = {
  args: account,
  play: openUsage,
};

/*
 * The extra item is inside Manage, so a closed menu draws what Account already draws.
 * The detail is portalled, so the click goes through the page rather than the canvas.
 */
export const AnotherAccount: Story = {
  args: anotherAccount,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Usage' }));
    const page = within(document.body);

    await page.findByText('you@work.com');
    await userEvent.click(page.getByRole('button', { name: 'Manage' }));
  },
};
