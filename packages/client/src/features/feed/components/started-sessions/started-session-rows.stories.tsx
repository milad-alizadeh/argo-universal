import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { View } from 'react-native';
import { action } from 'storybook/actions';
import { StartedSessionRows } from './started-session-rows';
import { startedAlone, startedTogether } from './started-session-rows-fixtures';
import {
  WithoutSessionRows as NoSessionRows,
  WithStartedSessionRows,
} from './started-session-rows.mocks';

const meta = {
  title: 'Feed/StartedSessionRows',
  component: StartedSessionRows,
  decorators: [
    (Story): JSX.Element => (
      <WithStartedSessionRows onSelect={action('Open Session')}>
        <View className="w-full max-w-column p-4">
          <Story />
        </View>
      </WithStartedSessionRows>
    ),
  ],
  argTypes: { item: { control: false } },
  args: startedTogether,
} satisfies Meta<typeof StartedSessionRows>;

export default meta;

type Story = StoryObj<typeof meta>;

// Four Sessions started together, on one plate: running, needs input, done with a pull request, failed.
export const StartedTogether: Story = { args: startedTogether };

// One Session started on its own.
export const StartedAlone: Story = { args: startedAlone };

// Where the App draws no Session rows, the calls that started them draw as Tool calls.
export const AsToolCalls: Story = {
  args: startedTogether,
  decorators: [
    (Story): JSX.Element => (
      <NoSessionRows>
        <Story />
      </NoSessionRows>
    ),
  ],
};
