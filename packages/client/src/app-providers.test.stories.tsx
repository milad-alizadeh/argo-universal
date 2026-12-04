import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor } from 'storybook/test';
import { ownServerId } from '#lib/product/server-scope';
import { ConnectionMock, NoServerMock } from './app-providers.mocks';
import {
  mockWebSocket,
  ownComputerName,
  pairedComputerName,
  pairedIp,
  pairedPort,
} from './websocket-report.mocks';

const oneOpenConnection = 'Open Connections: 1';

const noClosedConnections = 'Closed Connections: 0';

// AppProviders opens a real Connection, so these stories swap the browser's WebSocket for a mock.
const meta = {
  title: 'Tests/AppProviders',
  component: ConnectionMock,
  beforeEach: mockWebSocket,
} satisfies Meta<typeof ConnectionMock>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ClosesItsConnectionOnUnmount: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await expect(await canvas.findByText(oneOpenConnection)).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: 'Unmount' }));
    await expect(await canvas.findByText('Open Connections: 0')).toBeVisible();
    await expect(canvas.getByText('Closed Connections: 1')).toBeVisible();
  },
};

const keptServersKey = 'known-servers';

// A Server this Device has paired with, as Pairing kept it; the App only reads the list.
const keepPairedServerAt = (host: string, name: string): (() => void) => {
  window.localStorage.setItem(
    keptServersKey,
    JSON.stringify([
      {
        name,
        key: 'studio-key',
        address: { host, port: pairedPort },
      },
    ]),
  );

  return () => window.localStorage.removeItem(keptServersKey);
};

const keepPairedServer = (): (() => void) =>
  keepPairedServerAt('studio.local', 'Studio');

export const ReplacesAStoredAddressWithTheServerName: Story = {
  beforeEach: () => keepPairedServerAt(pairedIp, pairedIp),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await expect(
      await canvas.findByRole('button', {
        name: `Look at ${pairedComputerName}`,
      }),
    ).toBeVisible();
    await waitFor(() =>
      expect(window.localStorage.getItem(keptServersKey)).toContain(
        `"name":"${pairedComputerName}"`,
      ),
    );
    await expect(window.localStorage.getItem(keptServersKey)).toContain(
      `"host":"${pairedIp}"`,
    );
    await expect(canvas.getByText(noClosedConnections)).toBeVisible();
  },
};

/*
 * An App that has paired with a second computer holds a Connection to each Server (ADR-0022), and goes on reading the
 * Server it is looking at through that one's Connection.
 */
export const HoldsAConnectionToEachServer: Story = {
  beforeEach: keepPairedServer,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await expect(await canvas.findByText('Open Connections: 2')).toBeVisible();
    await expect(canvas.getByText(noClosedConnections)).toBeVisible();
  },
};

export const SharesOneCacheAndKeepsServerAnswersApart: Story = {
  args: { readServerAnswer: true },
  beforeEach: keepPairedServer,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await expect(
      await canvas.findByText(`Answer: ${ownComputerName}`),
    ).toBeVisible();

    await userEvent.click(
      await canvas.findByRole('button', {
        name: `Look at ${pairedComputerName}`,
      }),
    );

    await expect(
      await canvas.findByText(`Answer: ${pairedComputerName}`),
    ).toBeVisible();
    await expect(canvas.getByText('Caches the screens saw: 1')).toBeVisible();
    await expect(
      await canvas.findByText(
        `Answers the screens saw: ${ownServerId}=${ownComputerName}, studio-key=${pairedComputerName}`,
      ),
    ).toBeVisible();
    await expect(canvas.getByText('Open Connections: 2')).toBeVisible();
    await expect(canvas.getByText(noClosedConnections)).toBeVisible();
  },
};

/*
 * A page opened on another Server, such as a Session row on the Mac mini, opens once that Server's screens have
 * mounted: a navigation sent while the switch remounts the screens is lost to the ones going away.
 */
export const OpensAPageOnceAnotherServersScreensHaveMounted: Story = {
  beforeEach: keepPairedServer,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Open a page on Studio' }),
    );

    await expect(
      await canvas.findByText('Opened on: studio-key'),
    ).toBeVisible();
  },
};

export const GivesScreensAnOpenConnectionUnderStrictMode: Story = {
  args: { strictMode: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));

    // A closed Connection reads idle, so the screens never saw one.
    await expect(
      await canvas.findByText(
        'Connection states the screens saw: connecting, pending',
      ),
    ).toBeVisible();
    await expect(canvas.getByText(oneOpenConnection)).toBeVisible();
    // StrictMode repeats the subscription; the first Connection closes before it allows a WebSocket.
    await expect(canvas.getByText('Screen subscriptions: 2')).toBeVisible();
    await expect(canvas.getByText(noClosedConnections)).toBeVisible();
  },
};

export const ReconnectsAfterServerChanges: Story = {
  args: { strictMode: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await expect(await canvas.findByText(oneOpenConnection)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Switch Server' }),
    );
    await expect(
      await canvas.findByText('Server: ws://127.0.0.1:7338'),
    ).toBeVisible();
    await expect(canvas.getByText(oneOpenConnection)).toBeVisible();
    await expect(canvas.getByText('Closed Connections: 1')).toBeVisible();
    await expect(
      canvas.getByText(
        'Connection states the screens saw: connecting, pending',
      ),
    ).toBeVisible();
  },
};

export const DrawsItsScreensWhenNoServerIsPaired: Story = {
  render: () => <NoServerMock />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Pairing')).toBeVisible();
  },
};
