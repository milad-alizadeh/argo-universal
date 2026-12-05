import { NotificationPushRegistration } from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import {
  createTRPCClient,
  TRPCClientError,
  type TRPCClient,
  type TRPCLink,
} from '@trpc/client';
import { observable } from '@trpc/server/observable';
import { useEffect, useState, type JSX } from 'react';
import { Button, Text } from 'react-native';
import type { z } from 'zod';
import {
  type Connection,
  ConnectionContext,
  TRPCProvider,
  useConnectionState,
} from '#features/connection';
import { ServersContext } from '#features/servers';
import { ownServerId, ownServerName } from '#lib/product/server-scope';
import {
  connectionOf,
  watchConnection,
  type ConnectionWatch,
  type Link,
} from '../../../mocks/feed/connection-link';
import {
  type DeviceNotifications,
  DeviceNotificationsContext,
} from './device-notifications';
import { usePushRegistration } from './use-push-registration';

const ignore = (): void => {};

const own = { id: ownServerId, name: ownServerName, serverDevice: true };

const paired = { id: 'paired', name: 'Paired Server', serverDevice: false };

export const token = 'ExpoPushToken[paired-iphone]';

export function markAppCacheOffline(): () => void {
  const wasOnline = onlineManager.isOnline();
  onlineManager.setOnline(false);

  return (): void => onlineManager.setOnline(wasOnline);
}

const device: DeviceNotifications = {
  settings: {
    enabled: true,
    permission: 'Allowed',
    busy: false,
    choose: ignore,
  },
  delivery: { kind: 'push', token, badge: true },
  sessionBadge: {
    platform: 'ios',
    present: (): (() => void) => ignore,
  },
};

type Registration = z.output<typeof NotificationPushRegistration>;

function PairingProbe({
  connection,
}: {
  connection: ConnectionWatch;
}): JSX.Element {
  const [oneServer, setOneServer] = useState(true);

  return (
    <>
      <Button title="Pair second Server" onPress={() => setOneServer(false)} />
      <ServersContext.Provider
        value={{
          servers: oneServer ? [own] : [own, paired],
          lookingAt: ownServerId,
          look: ignore,
          add: ignore,
          remove: ignore,
        }}
      >
        <DeviceNotificationsContext.Provider value={device}>
          <RegistrationProbe connection={connection} />
        </DeviceNotificationsContext.Provider>
      </ServersContext.Provider>
      <Text>{oneServer ? 'Single Server' : 'Multiple Servers'}</Text>
    </>
  );
}

function RegistrationProbe({
  connection,
}: {
  connection: ConnectionWatch;
}): null {
  const state = useConnectionState();
  usePushRegistration();
  useEffect(() => connection.note(state), [connection, state]);

  return null;
}

function registrationLink(
  calls: Registration[],
  failFirst: boolean,
): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        if (op.path !== 'notifications.setPushRegistration')
          throw new Error(`Unexpected procedure ${op.path}`);

        calls.push(NotificationPushRegistration.parse(op.input));

        if (failFirst && calls.length === 1) {
          observer.error(new TRPCClientError('Connection dropped'));

          return;
        }

        observer.next({ result: { data: undefined } });
        observer.complete();
      });
}

interface PairingFixture {
  calls: Registration[];
  connection: Connection;
  watch: ConnectionWatch;
  client: TRPCClient<AppRouter>;
  cache: QueryClient;
}

export function pairingFixture(failFirst = false): PairingFixture {
  const link: Link = { state: 'open', listeners: new Set() };
  const calls: Registration[] = [];

  return {
    calls,
    connection: connectionOf(link),
    watch: watchConnection(link),
    client: createTRPCClient<AppRouter>({
      links: [registrationLink(calls, failFirst)],
    }),
    cache: new QueryClient(),
  };
}

export function PushRegistrationPreview({
  fixture,
}: {
  fixture: PairingFixture;
}): JSX.Element {
  return (
    <ConnectionContext.Provider value={fixture.connection}>
      <QueryClientProvider client={fixture.cache}>
        <TRPCProvider
          trpcClient={fixture.client}
          queryClient={fixture.cache}
          keyPrefix="old-server"
        >
          <PairingProbe connection={fixture.watch} />
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}
