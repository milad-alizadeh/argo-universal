import type { DesktopBridge } from '@repo/contracts';
import { renderCounter } from '@repo/kit/mocks/render-counts';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { Profiler, type ReactElement } from 'react';
import { Text } from 'react-native';
import { expect, waitFor, within } from 'storybook/test';
import { z } from 'zod';
import { SessionBadge, useAttentionCounts } from '#features/notifications';
import { ownServerId } from '#lib/product/server-scope';
import { AppProviders } from './app-providers';
import {
  guideHref,
  linkPreviewReads,
  LinkPreviewProvidersMock,
  mockLinkPreviewRequests,
  videoTitle,
} from './app-providers-link-previews.mocks';
import {
  clearLocalRowItems,
  mockSessionRowRequests,
  SessionRowProvidersMock,
} from './app-providers-row-items.mocks';
import {
  ConnectionMock,
  FollowUpDismissalMock,
  NoServerMock,
  openOverMockSocket,
} from './app-providers.mocks';
import { RetainedSessionPanelsMock } from './frame-session-panels.mocks';
import {
  conversationSubscriptions,
  mockWebSocket,
  mockWebSocketRequests,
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

const lookedAtServerKey = 'looking-at-server';

// A Server this Device has paired with, as Pairing kept it; the App only reads the list.
const keepPairedServerAt = (host: string, name: string): (() => void) => {
  window.localStorage.removeItem(lookedAtServerKey);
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

  return () => {
    window.localStorage.removeItem(keptServersKey);
    window.localStorage.removeItem(lookedAtServerKey);
  };
};

const keepPairedServer = (): (() => void) =>
  keepPairedServerAt('studio.local', 'Studio');

const CountsRequest = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({ path: z.literal('session.counts') }),
});

function mockServerCounts(): () => void {
  return mockWebSocketRequests((address, message, reply) => {
    const request = CountsRequest.safeParse(message).data;

    if (!request) return;

    reply(
      JSON.stringify({
        id: request.id,
        result: {
          type: 'data',
          data: {
            attention: address.port === String(pairedPort) ? 2 : 1,
            scheduledAttention: 0,
          },
        },
      }),
    );
  });
}

function SessionBadgeProbe(): ReactElement {
  const { attention } = useAttentionCounts();

  return (
    <>
      <SessionBadge />
      <Text>{`Sessions rail count: ${attention}`}</Text>
    </>
  );
}

export const PublishesTheSameTotalAsTheSessionsRail: Story = {
  beforeEach: [keepPairedServer, mockServerCounts],
  play: async ({ mount, canvas }) => {
    const original = window.argo;
    const totals: number[] = [];
    Reflect.set(window, 'argo', {
      setSessionBadge: (count: number): void => {
        totals.push(count);
      },
    });

    try {
      await mount(
        <AppProviders
          serverUrl="ws://127.0.0.1:7337"
          openServer={openOverMockSocket}
        >
          <SessionBadgeProbe />
        </AppProviders>,
      );
      await expect(
        await canvas.findByText('Sessions rail count: 3'),
      ).toBeVisible();
      await waitFor(() => expect(totals.at(-1)).toBe(3));
    } finally {
      Reflect.set(window, 'argo', original);
    }
  },
};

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

const renders = renderCounter();

export const SharesOneCacheAndKeepsServerAnswersApart: Story = {
  args: { readServerAnswer: true },
  beforeEach: keepPairedServer,
  render: (args) => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <ConnectionMock {...args} />
    </Profiler>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await expect(
      await canvas.findByText(`Answer: ${ownComputerName}`),
    ).toBeVisible();

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(
        await canvas.findByRole('button', {
          name: `Look at ${pairedComputerName}`,
        }),
      );
      await expect(
        await canvas.findByText(`Answer: ${pairedComputerName}`),
      ).toBeVisible();
    });

    await expect(counts.ScreenAnswerMock?.mounts).toBe(0);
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

export const KeepsSessionRowAnswersWithTheirServer: Story = {
  beforeEach: [keepPairedServer, mockSessionRowRequests],
  render: () => <SessionRowProvidersMock />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Laptop issue')).toBeVisible();
    await expect(await canvas.findByText('Studio issue')).toBeVisible();

    clearLocalRowItems();

    await expect(await canvas.findByText('No local issue')).toBeVisible();
    await expect(canvas.queryByText('Laptop issue')).not.toBeInTheDocument();
    await expect(canvas.getByText('Studio issue')).toBeVisible();
  },
};

export const FeedAndHoverShareTheVideoPreview: Story = {
  beforeEach: () => mockLinkPreviewRequests('video'),
  render: () => <LinkPreviewProvidersMock withVideo />,
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole('button', { name: 'Play video, ' + videoTitle }),
    ).toBeVisible();
    await expect(linkPreviewReads()).toBe(1);

    await userEvent.hover(canvas.getByRole('link', { name: 'the video' }));

    const preview = await within(document.body).findByRole('dialog', {
      name: 'Link preview',
    });

    await expect(preview).toHaveTextContent(videoTitle);
    await expect(linkPreviewReads()).toBe(1);
  },
};

function unavailablePreview(kind: 'null' | 'error'): Story {
  return {
    beforeEach: () => mockLinkPreviewRequests(kind),
    render: () => <LinkPreviewProvidersMock />,
    play: async ({ canvas, userEvent }) => {
      await userEvent.hover(canvas.getByRole('link', { name: 'the guide' }));
      await waitFor(() => expect(linkPreviewReads()).toBe(1));
      await expect(
        await canvas.findByText(
          kind === 'null' ? 'Guide reply: empty' : 'Guide reply: error',
        ),
      ).toBeVisible();

      const page = within(document.body);

      await expect(await page.findByRole('tooltip')).toHaveTextContent(
        guideHref,
      );
      await expect(
        page.queryByRole('dialog', { name: 'Link preview' }),
      ).not.toBeInTheDocument();
    },
  };
}

export const NullPreviewKeepsTheUrl = unavailablePreview('null');

export const FailedPreviewKeepsTheUrl = unavailablePreview('error');

const localServerScope = 'Looking at: server-device';

const dismissSuggestion = 'Dismiss the suggestion';

export const DismissalBelongsToItsServer: Story = {
  beforeEach: keepPairedServer,
  render: () => <FollowUpDismissalMock />,
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(localServerScope)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: dismissSuggestion }),
    );
    await expect(canvas.getByText('Dismissed')).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: switchToStudio }));
    await expect(await canvas.findByText(studioServerScope)).toBeVisible();
    await expect(canvas.getByText('Offered')).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: switchToLocal }));
    await expect(await canvas.findByText(localServerScope)).toBeVisible();
    await expect(canvas.getByText('Dismissed')).toBeVisible();
  },
};

export const ForgetsTheOldestDismissal: Story = {
  render: () => <FollowUpDismissalMock />,
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(localServerScope)).toBeVisible();

    const dismiss = canvas.getByRole('button', {
      name: dismissSuggestion,
    });

    const next = canvas.getByRole('button', { name: 'Visit next Session' });

    await userEvent.click(dismiss);

    for (let index = 0; index < 20; index += 1) {
      await userEvent.click(next);
      await expect(canvas.getByText('Offered')).toBeVisible();
      await userEvent.click(dismiss);
    }

    await userEvent.click(
      canvas.getByRole('button', { name: 'Return to first Session' }),
    );
    await expect(canvas.getByText('Offered')).toBeVisible();
  },
};

const dismissalRenders = renderCounter('follow-up dismissal');

export const DismissalDoesNotRedrawAnotherSession: Story = {
  render: () => (
    <Profiler id={dismissalRenders.id} onRender={dismissalRenders.onRender}>
      <FollowUpDismissalMock observeOther />
    </Profiler>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(
      await canvas.findByText('Other Session offers its suggestion'),
    ).toBeVisible();

    const counts = await dismissalRenders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: dismissSuggestion }),
      );
      await expect(canvas.getByText('Dismissed')).toBeVisible();
    });

    await expect(counts.OtherSessionDismissal).toBeUndefined();
  },
};

const switchToStudio = 'Switch to studio-key';

const switchToLocal = 'Switch to server-device';

const studioServerScope = 'Looking at: studio-key';

const pluginTabOpen = 'Plugin tab is open';

const pluginTabClosed = 'Plugin tab is closed';

export const SessionPanelsBelongToTheirServer: Story = {
  beforeEach: keepPairedServer,
  render: () => <RetainedSessionPanelsMock />,
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText(localServerScope)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Open Plugin tab' }),
    );
    await expect(canvas.getByText(pluginTabOpen)).toBeVisible();

    await userEvent.click(
      canvas.getByRole('button', { name: 'Visit another Session' }),
    );
    await expect(canvas.getByText(pluginTabClosed)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Revisit first Session' }),
    );
    await expect(canvas.getByText(pluginTabOpen)).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: switchToStudio }));
    await expect(await canvas.findByText(studioServerScope)).toBeVisible();
    await expect(canvas.getByText(pluginTabClosed)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: switchToLocal }));
    await expect(await canvas.findByText(localServerScope)).toBeVisible();
    await expect(canvas.getByText(pluginTabOpen)).toBeVisible();
  },
};

export const KeepsTheConversationOnItsServerWhenTheFrameSwitches: Story = {
  args: { carryConversation: true, readServerAnswer: true },
  beforeEach: () => {
    const forgetPaired = keepPairedServer();
    const key = 'looking-at-server';
    window.localStorage.setItem(key, ownServerId);

    return () => {
      forgetPaired();
      window.localStorage.removeItem(key);
    };
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Place Conversation' }),
    );

    await waitFor(() => expect(conversationSubscriptions).toEqual(['7337']));
    await userEvent.click(
      await canvas.findByRole('button', {
        name: `Look at ${pairedComputerName}`,
      }),
    );

    await expect(
      await canvas.findByText(`Answer: ${pairedComputerName}`),
    ).toBeVisible();
    await expect(conversationSubscriptions).toEqual(['7337']);
  },
};

const ScreenSightRequestsSubscription = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({ path: z.literal('screenSight.requests') }),
});

const ScreenSightAnswer = z.object({
  method: z.literal('mutation'),
  params: z.object({
    path: z.literal('screenSight.answer'),
    input: z.looseObject({ requestId: z.string() }),
  }),
});

const ownPort = '7337';

// What the desktop App's Connections hear and answer about screen sight, by the port each Server listens on.
interface ScreenSightTraffic {
  listening: Map<string, (requestId: string) => void>;
  answers: { port: string; requestId: string }[];
}

const screenSight: ScreenSightTraffic = { listening: new Map(), answers: [] };

// A Server sends the desktop App a capture request over the subscription the App opened on it.
const askFrom = (port: string, requestId: string): void => {
  const ask = screenSight.listening.get(port);

  if (!ask) throw new Error(`No screen sight subscription on port ${port}`);
  ask(requestId);
};

// The desktop App's preload, with a capture that always takes its picture; its other surfaces are absent.
interface DesktopBridgeStub {
  links: { onOpen: () => () => void };
  screen: NonNullable<DesktopBridge['screen']>;
}

const desktopBridgeStub: DesktopBridgeStub = {
  links: { onOpen: (): (() => void) => (): void => {} },
  screen: {
    capture: (): ReturnType<DesktopBridgeStub['screen']['capture']> =>
      Promise.resolve({
        status: 'captured',
        image: { mimeType: 'image/png', data: 'AAAA' },
      }),
    setEnabled: (): void => {},
  },
};

const setDesktopBridge = (bridge: DesktopBridgeStub | Window['argo']): void => {
  Object.defineProperty(window, 'argo', { value: bridge, configurable: true });
};

function stubDesktopBridge(): () => void {
  const browserBridge = window.argo;
  setDesktopBridge(desktopBridgeStub);

  return (): void => setDesktopBridge(browserBridge);
}

function mockScreenSightRequests(): () => void {
  screenSight.listening.clear();
  screenSight.answers.splice(0);

  return mockWebSocketRequests((address, message, reply) => {
    const answer = ScreenSightAnswer.safeParse(message).data;

    if (answer) {
      screenSight.answers.push({
        port: address.port,
        requestId: answer.params.input.requestId,
      });

      return;
    }

    const request = ScreenSightRequestsSubscription.safeParse(message).data;

    if (!request) return;

    screenSight.listening.set(address.port, (requestId) =>
      reply(
        JSON.stringify({
          id: request.id,
          result: {
            type: 'data',
            data: {
              type: 'capture',
              requestId,
              requester: { kind: 'agent', sessionId: 'session-1' },
            },
          },
        }),
      ),
    );
  });
}

// The desktop App listens for capture requests on every held Server while it shows the paired one.
const captureListeners = {
  args: { listenForCaptures: true },
  beforeEach: (): (() => void) => {
    const forgetPaired = keepPairedServer();
    const restoreBridge = stubDesktopBridge();
    const restoreSockets = mockScreenSightRequests();

    return (): void => {
      restoreSockets();
      restoreBridge();
      forgetPaired();
    };
  },
} satisfies Story;

const showPairedServer = async ({
  canvas,
  userEvent,
}: Parameters<NonNullable<Story['play']>>[0]): Promise<void> => {
  await userEvent.click(canvas.getByRole('button', { name: 'Mount' }));
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Look at Studio' }),
  );
  await waitFor(() =>
    expect([...screenSight.listening.keys()].sort()).toEqual([
      ownPort,
      String(pairedPort),
    ]),
  );
};

// An Agent on this Mac's Server sees the screen while the desktop App shows a paired Server.
export const AnswersItsOwnServersCaptureWhileShowingAPairedServer: Story = {
  ...captureListeners,
  play: async (context) => {
    await showPairedServer(context);
    askFrom(ownPort, 'screen-own');

    await waitFor(() =>
      expect(screenSight.answers).toEqual([
        { port: ownPort, requestId: 'screen-own' },
      ]),
    );
  },
};

// A paired Server's request, such as for a running Screen share, is answered over that Server's own Connection.
export const AnswersAPairedServersCaptureOverItsConnection: Story = {
  ...captureListeners,
  play: async (context) => {
    await showPairedServer(context);
    askFrom(String(pairedPort), 'screen-paired');

    await waitFor(() =>
      expect(screenSight.answers).toEqual([
        { port: String(pairedPort), requestId: 'screen-paired' },
      ]),
    );
  },
};
