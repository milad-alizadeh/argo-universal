import { sessionRowSlotId, type SlotItems } from '@repo/contracts/plugins/wire';
import type { ReactElement } from 'react';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { z } from 'zod';
import { AppProviders } from './app-providers';
import { openOverMockSocket } from './app-providers.mocks';
import { useSessionRowPlugins } from './features/plugins/hooks/use-session-row-plugins';
import { useOtherServers, useServerScopeComponent } from './features/servers';
import { mockWebSocketRequests } from './websocket-report.mocks';

const sessionId = 'same-session';

const sessions = [{ sessionId, projectId: 'same-project' }];

const rowIds = [sessionId];

const RowRequest = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({
    path: z.literal('plugins.slotItems'),
    input: z.object({ slotId: z.literal(sessionRowSlotId) }),
  }),
});

let sendLocal: ((items: SlotItems) => void) | undefined;

function answer(text: string): SlotItems {
  return {
    [sessionId]: {
      items: [{ pluginId: 'issues', item: { text } }],
      overflow: [],
    },
  };
}

export function mockSessionRowRequests(): () => void {
  const restore = mockWebSocketRequests((url, data, reply) => {
    const parsed: unknown = JSON.parse(data);

    for (const message of Array.isArray(parsed) ? parsed : [parsed]) {
      const request = RowRequest.safeParse(message).data;

      if (!request) continue;

      const send = (items: SlotItems): void =>
        reply(
          JSON.stringify({
            id: request.id,
            result: { type: 'data', data: items },
          }),
        );

      reply(JSON.stringify({ id: request.id, result: { type: 'started' } }));

      if (url.hostname === 'studio.local') send(answer('Studio issue'));
      else {
        sendLocal = send;
        send(answer('Laptop issue'));
      }
    }
  });

  return () => {
    restore();
    sendLocal = undefined;
  };
}

export function clearLocalRowItems(): void {
  if (!sendLocal) throw new Error('The Laptop Session row is not subscribed');

  sendLocal({});
}

export function SessionRowProvidersMock(): ReactElement {
  return (
    <AppProviders
      serverUrl="ws://127.0.0.1:7337"
      openServer={openOverMockSocket}
    >
      <SessionRowsMock empty="No local issue" />
      <OtherSessionRowsMock />
    </AppProviders>
  );
}

function OtherSessionRowsMock(): ReactElement | null {
  const ServerScope = useServerScopeComponent();
  const servers = useOtherServers();

  return ServerScope ? (
    <>
      {servers.map(({ id }) => (
        <ServerScope key={id} serverId={id}>
          <SessionRowsMock empty="No Studio issue" />
        </ServerScope>
      ))}
    </>
  ) : null;
}

function SessionRowsMock({ empty }: { empty: string }): ReactElement {
  const { rows, onRowsDrawn } = useSessionRowPlugins(sessions);

  useEffect(() => onRowsDrawn?.(rowIds), [onRowsDrawn]);

  return <Text>{rows.get(sessionId)?.items.at(0)?.item.text ?? empty}</Text>;
}
