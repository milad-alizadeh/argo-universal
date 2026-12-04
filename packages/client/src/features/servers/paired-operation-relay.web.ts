import type {
  PairedServerAnswer,
  PairedServerRequest,
} from '@repo/contracts/operations/paired-servers';
import { useEffect, useEffectEvent } from 'react';
import type { OpenConnection } from '#features/connection';
import { ownServerId } from '#lib/product/server-scope';
import type { ServerConnections } from './server-connections';
import type { AppServers } from './servers-context';

const discoveryTimeoutMs = 3_000;

const forwardingTimeoutMs = 25_000;

type RelayProps = {
  servers: AppServers['servers'];
  connections: ServerConnections;
};

type Destination = {
  id: string;
  name: string;
  connection: OpenConnection;
};

async function destinations({
  servers,
  connections,
}: RelayProps): Promise<Destination[]> {
  const found = await Promise.allSettled(
    servers.flatMap(({ id, name, serverDevice }) => {
      const connection = connections.get(id);

      if (
        serverDevice ||
        !connection ||
        connection.connection.state() !== 'open'
      )
        return [];

      return [
        connection.client.navigation.server
          .query(undefined, {
            signal: AbortSignal.timeout(discoveryTimeoutMs),
          })
          .then(({ serverId }) => ({ id: serverId, name, connection })),
      ];
    }),
  );

  return found.flatMap((entry) =>
    entry.status === 'fulfilled' ? [entry.value] : [],
  );
}

async function answerRequest(
  request: PairedServerRequest,
  props: RelayProps,
): Promise<PairedServerAnswer> {
  try {
    const reachable = await destinations(props);

    if (request.type === 'list')
      return {
        ok: true,
        result: reachable.map(({ id, name }) => ({ id, name })),
      };

    const matches = reachable.filter(({ id }) => id === request.server);
    const [destination] = matches;

    if (matches.length !== 1 || !destination)
      return { ok: false, message: 'Paired Server is unavailable' };

    return {
      ok: true,
      result:
        await destination.connection.client.operations.runForwarded.mutate(
          request.operation,
          { signal: AbortSignal.timeout(forwardingTimeoutMs) },
        ),
    };
  } catch (cause) {
    return {
      ok: false,
      message:
        cause instanceof Error
          ? cause.message
          : 'Paired Server Operation failed',
    };
  }
}

// Listen on the App's own Server even when its Screens show a paired Server.
export function PairedOperationRelay(props: RelayProps): null {
  const local = props.connections.get(ownServerId);

  const reply = useEffectEvent((request: PairedServerRequest) =>
    answerRequest(request, props),
  );

  useEffect(() => {
    if (!local || typeof globalThis.window?.argo?.links?.onOpen !== 'function')
      return;

    let failed = false;

    const listen = (): { unsubscribe: () => void } =>
      local.client.operations.pairedRequests.subscribe(undefined, {
        onError: () => {
          failed = true;
        },
        onData(event) {
          if (event.type !== 'request') return;

          void reply(event.request)
            .then((answer) =>
              local.client.operations.pairedReply.mutate({
                requestId: event.requestId,
                answer,
              }),
            )
            .catch(() => {});
        },
      });

    let subscription = listen();

    const stopWatching = local.connection.subscribe(() => {
      if (!failed || local.connection.state() !== 'open') return;

      subscription.unsubscribe();
      failed = false;
      subscription = listen();
    });

    return (): void => {
      stopWatching();
      subscription.unsubscribe();
    };
  }, [local]);

  return null;
}
