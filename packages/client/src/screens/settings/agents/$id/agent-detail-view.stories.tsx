import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { AgentDetailView } from './agent-detail-view';
import {
  agentWithEnvironment,
  agentWithoutEnvironment,
  signedInAccount,
  signedOutAccount,
  signInMethods,
  unreportedAccount,
} from './agent-detail-view-fixtures';

const meta = {
  title: 'Screens/Settings/Agent',
  component: AgentDetailView,
  argTypes: {
    title: { control: 'text' },
    agent: { control: false },
  },
  parameters: { screenPreview: true },
  args: {
    title: 'Claude Agent',
    agent: agentWithEnvironment,
    onEnvironmentChange: action('change launch environment'),
    onBack: action('back'),
  },
} satisfies Meta<typeof AgentDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const accountActions = {
  onSignOut: action('sign out'),
  onAskSignOut: action('ask to sign out'),
};

const signIn = {
  ...signInMethods,
  onAuthenticate: action('authenticate'),
  onCancel: action('cancel sign-in'),
};

export const SignedIn: Story = {
  args: { account: { ...signedInAccount, ...accountActions } },
};

// An account in its own directory, which Sign in with another account can replace.
export const SignedInOwnDirectory: Story = {
  args: {
    account: {
      ...signedInAccount,
      ...accountActions,
      account: { ...signedInAccount.account, sharesCliSignIn: false },
    },
  },
};

export const SignedOut: Story = {
  args: { account: { ...signedOutAccount, ...accountActions, signIn } },
};

export const SigningIn: Story = {
  args: {
    account: {
      ...signedOutAccount,
      ...accountActions,
      signIn: { ...signIn, pending: true },
    },
  },
};

export const AccountNotReported: Story = {
  args: { account: { ...unreportedAccount, ...accountActions } },
};

export const NoVariables: Story = { args: { agent: agentWithoutEnvironment } };

export const Loading: Story = { args: { agent: { status: 'loading' } } };

export const Missing: Story = {
  args: { title: 'old-agent', agent: { status: 'missing' } },
};
