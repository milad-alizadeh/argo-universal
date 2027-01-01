import { findToast } from '@repo/kit/mocks/find-toast';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn } from 'storybook/test';
import { McpServerListView } from './mcp-server-list-view';
import { connectedSentry } from './mcp-server-list-view-fixtures';

const meta = {
  title: 'Tests/Screens/Settings/MCP servers',
  component: McpServerListView,
  parameters: { screenPreview: true },
  args: {
    servers: { status: 'loaded', servers: [connectedSentry] },
    onOpenServer: fn(),
  },
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta<typeof McpServerListView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ARowNamesItsAccountAndOpensItsServer: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('link', {
        name: `${connectedSentry.name}, ${connectedSentry.state}`,
      }),
    );
    await expect(args.onOpenServer).toHaveBeenCalledWith(connectedSentry.id);
  },
};

export const ShowsALoadErrorAsAToast: Story = {
  args: { servers: { status: 'error' } },
  play: async ({ canvas }) => {
    await expect(await findToast('Could not load MCP servers')).toBeVisible();
    await expect(canvas.getByText('Loading MCP servers…')).toBeVisible();
  },
};
