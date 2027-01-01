import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { McpServerDetailView } from './mcp-server-detail-view';
import {
  connectedServer,
  connectingServer,
  disconnectedServer,
  failingServer,
  newServer,
  unnamedServer,
} from './mcp-server-detail-view-fixtures';

const meta = {
  title: 'Screens/Settings/MCP server',
  component: McpServerDetailView,
  argTypes: {
    server: { control: false },
    paired: { control: 'boolean' },
  },
  parameters: { screenPreview: true },
  args: {
    serverId: 'sentry',
    server: newServer,
    serverDeviceName: 'Studio',
    paired: false,
    onConnect: action('connect'),
    onCancel: action('cancel'),
    onDisconnect: action('disconnect'),
    onBack: action('back'),
  },
} satisfies Meta<typeof McpServerDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Connecting: Story = { args: { server: connectingServer } };

export const Connected: Story = { args: { server: connectedServer } };

export const AccountUnknown: Story = { args: { server: unnamedServer } };

export const Failing: Story = { args: { server: failingServer } };

export const Revoked: Story = {
  args: { server: disconnectedServer, revocation: 'confirmed' },
};

export const RevocationUnconfirmed: Story = {
  args: { server: disconnectedServer, revocation: 'unconfirmed' },
};

export const OnAPairedDevice: Story = { args: { paired: true } };

export const Loading: Story = { args: { server: { status: 'loading' } } };

export const LoadError: Story = { args: { server: { status: 'error' } } };

export const Missing: Story = {
  args: { serverId: 'gone', server: { status: 'missing' } },
};
