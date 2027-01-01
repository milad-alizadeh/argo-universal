import { findToast } from '@repo/kit/mocks/find-toast';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn, within } from 'storybook/test';
import { McpServerDetailView } from './mcp-server-detail-view';
import {
  connectedServer,
  connectingServer,
  disconnectedServer,
  newServer,
} from './mcp-server-detail-view-fixtures';

const body = within(document.body);

const disconnectName = 'Disconnect';

const openAlert = async (): Promise<ReturnType<typeof within>> =>
  within(await body.findByRole('dialog', { name: 'Disconnect Sentry?' }));

const meta = {
  title: 'Tests/Screens/Settings/MCP server',
  component: McpServerDetailView,
  parameters: { screenPreview: true },
  args: {
    serverId: 'sentry',
    server: connectedServer,
    serverDeviceName: 'Studio',
    paired: false,
    onConnect: fn(),
    onCancel: fn(),
    onDisconnect: fn(),
  },
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta<typeof McpServerDetailView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ConnectStartsTheSignIn: Story = {
  args: { server: newServer },
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.queryByRole('button', { name: disconnectName }),
    ).toBeNull();
    // What connecting grants is said before it is pressed (ADR-0065).
    await expect(
      canvas.getByText(/every tool the account allows, including ones/),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Connect' }));
    await expect(args.onConnect).toHaveBeenCalledOnce();
  },
};

export const AWaitingSignInCanOnlyBeCancelled: Story = {
  args: { server: connectingServer },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: /Connect/ })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onCancel).toHaveBeenCalledOnce();
  },
};

export const DisconnectAsksFirst: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const disconnect = canvas.getByRole('button', { name: disconnectName });
    await userEvent.click(disconnect);
    await userEvent.click(
      (await openAlert()).getByRole('button', { name: 'Cancel' }),
    );
    await expect(args.onDisconnect).not.toHaveBeenCalled();

    await userEvent.click(disconnect);
    await userEvent.click(
      (await openAlert()).getByRole('button', { name: disconnectName }),
    );
    await expect(args.onDisconnect).toHaveBeenCalledOnce();
  },
};

export const APairedDeviceIsToldWhereToConnect: Story = {
  args: { paired: true },
  play: async ({ args, canvas }) => {
    await expect(canvas.queryByRole('button', { name: /Connect/ })).toBeNull();
    await expect(canvas.getByText(args.serverDeviceName)).toBeVisible();
    // Disconnecting needs no browser, so it stays within reach from a phone.
    await expect(
      canvas.getByRole('button', { name: disconnectName }),
    ).toBeVisible();
  },
};

export const ClaimsARevocationOnlyWhenConfirmed: Story = {
  args: { server: disconnectedServer, revocation: 'unsupported' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/did not confirm/)).toBeVisible();
    await expect(canvas.queryByText(/confirmed it revoked/)).toBeNull();
  },
};

export const ShowsALoadErrorAsAToast: Story = {
  args: { server: { status: 'error' } },
  play: async ({ canvas }) => {
    await expect(await findToast('Could not load MCP servers')).toBeVisible();
    await expect(canvas.getByText('Loading the MCP server…')).toBeVisible();
  },
};
