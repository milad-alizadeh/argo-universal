import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { SessionAccountPill } from './session-account-pill';
import { namedAccount, unnamedAccount } from './session-account-pill-fixtures';

const meta = {
  title: 'Sessions/SessionAccountPill',
  component: SessionAccountPill,
  argTypes: { account: { control: false } },
  args: { account: namedAccount },
} satisfies Meta<typeof SessionAccountPill>;

export default meta;

type Story = StoryObj<typeof meta>;

// The Agent named the account the Session started on.
export const Named: Story = {};

// Argo could not read the account's name.
export const Unnamed: Story = { args: { account: unnamedAccount } };
