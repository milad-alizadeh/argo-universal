import { NotificationPushRegistration } from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient, type TRPCClient, type TRPCLink } from '@trpc/client';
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
import {
  connectionOf,
  watchConnection,
  type ConnectionWatch,
  type Link,
} from '../../../mocks/feed/connection-link';
import { usePushRegistration } from './use-push-registration';

type Registration = z.output<typeof NotificationPushRegistration>;

export const token = 'ExpoPushToken[paired-iphone]';

function PairingProbe({
  connection,
}: {
  connection: ConnectionWatch;
}): JSX.Element {
  const [oneServer, setOneServer] = useState(true);
  const state = useConnectionState();
  usePushRegistration(token, oneServer);

  useEffect(() => connection.note(state), [connection, state]);

  return (
    <>
      <Button title="Pair second Server" onPress={() => setOneServer(false)} />
      <Text>{oneServer ? 'Single Server' : 'Multiple Servers'}</Text>
    </>
  );
}

function registrationLink(calls: Registration[]): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        if (op.path !== 'notifications.setPushRegistration')
          throw new Error(`Unexpected procedure ${op.path}`);

        calls.push(NotificationPushRegistration.parse(op.input));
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

export function pairingFixture(): PairingFixture {
  const link: Link = { state: 'open', listeners: new Set() };
  const calls: Registration[] = [];

  return {
    calls,
    connection: connectionOf(link),
    watch: watchConnection(link),
    client: createTRPCClient<AppRouter>({ links: [registrationLink(calls)] }),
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
