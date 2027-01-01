import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { action } from 'storybook/actions';
import { McpServerListView } from './mcp-server-list-view';
import {
  connectedSentry,
  disconnectedSentry,
} from './mcp-server-list-view-fixtures';

const meta = {
  title: 'Screens/Settings/MCP servers',
  component: McpServerListView,
  argTypes: { servers: { control: false } },
  parameters: { screenPreview: true },
  args: {
    servers: { status: 'loaded', servers: [disconnectedSentry] },
    onOpenServer: action('open MCP server'),
  },
} satisfies Meta<typeof McpServerListView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Connected: Story = {
  args: { servers: { status: 'loaded', servers: [connectedSentry] } },
};

export const Loading: Story = { args: { servers: { status: 'loading' } } };

export const LoadError: Story = { args: { servers: { status: 'error' } } };
