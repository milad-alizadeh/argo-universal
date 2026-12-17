import type {
  ForwardedOperation,
  PairedServerAnswer,
  PairedServerRequest,
  RemoteOutcome,
} from '@repo/contracts/operations/paired-servers';
import { remoteOutcomeIdsLimit } from '@repo/contracts/operations/paired-servers';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { useEffect, useEffectEvent } from 'react';
import type { ConnectionState, OpenConnection } from '#features/connection';
import { ownServerId } from '#lib/product/server-scope';
import type { ServerConnections } from './server-connections';
import type { AppServers } from './servers-context';

const discoveryTimeoutMs = 3_000;

// A busy Device can answer late; one retry gets this long.
const retryTimeoutMs = 10_000;

const forwardingTimeoutMs = 25_000;

// What the relay needs of the App's Connection to one paired Server.
export interface PairedPeer {
  state: () => ConnectionState;
  discover: (timeoutMs: number) => Promise<{
    serverId: string;
    remoteStarter?: boolean;
    remoteFollowThrough?: boolean;
  }>;
  forward: (operation: ForwardedOperation, timeoutMs: number) => Promise<Json>;
}

type Peers = ReadonlyMap<string, PairedPeer>;

type Servers = AppServers['servers'];

type RelayProps = { servers: Servers; connections: ServerConnections };

type Held = Servers[number];

type Destination = {
  id: string;
  name: string;
  peer: PairedPeer;
  remoteStarter?: boolean;
  remoteFollowThrough?: boolean;
};

// A Server that missed the deadline is `slow`: a busy Device, not a refusal.
type Probe = { destination: Destination } | { failure: string; slow?: boolean };

const unavailable = (reason: string): PairedServerAnswer => ({
  ok: false,
  message: `Paired Server is unavailable: ${reason}`,
});

const peerOf = ({ client, connection }: OpenConnection): PairedPeer => ({
  state: () => connection.state(),
  discover: (timeoutMs) =>
    client.navigation.server.query(undefined, {
      signal: AbortSignal.timeout(timeoutMs),
    }),
  forward: (operation, timeoutMs) =>
    client.operations.runForwarded.mutate(operation, {
      signal: AbortSignal.timeout(timeoutMs),
    }),
});

async function probe(
  held: Held,
  peer: PairedPeer,
  timeoutMs: number,
): Promise<Probe> {
  try {
    const { serverId, remoteStarter, remoteFollowThrough } =
      await peer.discover(timeoutMs);

    return {
      destination: {
        id: serverId,
        name: held.name,
        peer,
        remoteStarter,
        remoteFollowThrough,
      },
    };
  } catch (cause) {
    return {
      failure: discoveryFailure(held, cause),
      slow: cause instanceof DOMException && cause.name === 'TimeoutError',
    };
  }
}

// A deadline means a busy Device; anything else is the Server's own refusal, which says more than a guess.
function discoveryFailure({ name }: Held, cause: unknown): string {
  if (cause instanceof DOMException && cause.name === 'TimeoutError')
    return `${name} did not answer the App in time; the App’s Device may be busy`;

  return `${name} refused the App’s discovery: ${cause instanceof Error ? cause.message : 'no reason given'}`;
}

async function probeHeld(
  held: Held,
  peer: PairedPeer | undefined,
  timeoutMs: number,
): Promise<Probe> {
  if (!peer) return { failure: `the App holds no Connection to ${held.name}` };
  const state = peer.state();

  return state === 'open'
    ? probe(held, peer, timeoutMs)
    : { failure: `the App’s Connection to ${held.name} is ${state}` };
}

// Each paired Server the App can reach, or why it cannot.
async function discover(
  servers: Servers,
  peers: Peers,
): Promise<Map<string, Probe>> {
  const probes = new Map<string, Probe>();

  await Promise.all(
    servers
      .filter((held) => !held.serverDevice)
      .map(async (held) => {
        probes.set(
          held.id,
          await probeHeld(held, peers.get(held.id), discoveryTimeoutMs),
        );
      }),
  );

  return probes;
}

const reachable = (probes: ReadonlyMap<string, Probe>): Destination[] =>
  [...probes.values()].flatMap((entry) =>
    'destination' in entry ? [entry.destination] : [],
  );

// A Server that is connected but slow is asked once more; nothing has run yet, so this is safe.
async function retrySlow(
  held: Held,
  peer: PairedPeer | undefined,
  first: Probe | undefined,
): Promise<Probe | undefined> {
  const slow = first && 'failure' in first && first.slow;

  return peer && slow ? probe(held, peer, retryTimeoutMs) : first;
}

function unreachableReason(
  held: Held | undefined,
  probes: ReadonlyMap<string, Probe>,
  target: string,
): string {
  if (!held) return `this App has no paired Server with the id ${target}`;
  const entry = probes.get(held.id);

  if (!entry)
    return `${held.name} is this Device’s own Server, not a paired one`;

  return 'failure' in entry
    ? entry.failure
    : `no Connection answers to ${target}`;
}

async function chooseDestination(
  request: Extract<PairedServerRequest, { type: 'run' }>,
  { servers, peers }: { servers: Servers; peers: Peers },
): Promise<Destination | PairedServerAnswer> {
  const probes = await discover(servers, peers);
  const held = servers.find(({ id }) => id === request.server);

  const retried =
    held && (await retrySlow(held, peers.get(held.id), probes.get(held.id)));

  if (held && retried) probes.set(held.id, retried);
  const matches = reachable(probes).filter(({ id }) => id === request.server);
  const [destination] = matches;

  if (matches.length > 1)
    return unavailable(
      `${matches.length} Connections answer to the Server id ${request.server}`,
    );

  return (
    destination ?? unavailable(unreachableReason(held, probes, request.server))
  );
}

async function runOn(
  request: Extract<PairedServerRequest, { type: 'run' }>,
  props: { servers: Servers; peers: Peers },
): Promise<PairedServerAnswer> {
  const chosen = await chooseDestination(request, props);

  if ('ok' in chosen) return chosen;
  const operation = { ...request.operation };

  // An older destination would run the Prompt but never offer its outcome back (ADR-0071).
  if (operation.starterTurnId && !chosen.remoteFollowThrough)
    return {
      ok: false,
      message: `${chosen.name} cannot report a Follow-through outcome back; update Argo there, or omit followThrough and read its Feed`,
    };

  // Older Servers validate the forwarded envelope strictly.
  if (!chosen.remoteStarter) delete operation.starterSessionId;

  return {
    ok: true,
    result: await chosen.peer.forward(operation, forwardingTimeoutMs),
  };
}

export async function answerRequest(
  request: PairedServerRequest,
  props: { servers: Servers; peers: Peers },
): Promise<PairedServerAnswer> {
  try {
    if (request.type === 'run') return await runOn(request, props);

    const probes = await discover(props.servers, props.peers);

    return {
      ok: true,
      result: reachable(probes).map(({ id, name }) => ({ id, name })),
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

// Hands a paired Server's Follow-through outcomes to the App's own Server, then acknowledges them (ADR-0071).
type Carrier = {
  serverId: string;
  peer: OpenConnection;
  local: OpenConnection;
};

// The Server id is the held Connection's, never one the paired Server claims for itself.
async function carry(
  { serverId, peer, local }: Carrier,
  outcomes: RemoteOutcome[],
): Promise<void> {
  await local.client.operations.acceptRemoteOutcomes.mutate({
    serverId,
    outcomes,
  });
  const ids = outcomes.map(({ id }) => id);

  for (let at = 0; at < ids.length; at += remoteOutcomeIdsLimit)
    await peer.client.operations.acknowledgeRemoteOutcomes.mutate({
      ids: ids.slice(at, at + remoteOutcomeIdsLimit),
    });
}

/*
 * Takes up a subscription again once its Connection is open after it ended, stopped or errored. A dropped Connection
 * loses no outcome: the destination offers every unacknowledged one again on the new subscription.
 */
function keepSubscribed(
  connection: OpenConnection['connection'],
  listen: (ended: () => void) => { unsubscribe: () => void },
): () => void {
  let failed = false;

  const ended = (): void => {
    failed = true;
  };

  let subscription = listen(ended);

  const stopWatching = connection.subscribe(() => {
    if (!failed || connection.state() !== 'open') return;

    subscription.unsubscribe();
    failed = false;
    subscription = listen(ended);
  });

  return (): void => {
    stopWatching();
    subscription.unsubscribe();
  };
}

function carryOutcomes(carrier: Carrier): () => void {
  const { peer } = carrier;

  return keepSubscribed(peer.connection, (ended) =>
    peer.client.operations.remoteOutcomes.subscribe(undefined, {
      onError: ended,
      onComplete: ended,
      onStopped: ended,
      onData(offered) {
        // A failed handover is offered again by the destination.
        void carry(carrier, offered).catch(() => {});
      },
    }),
  );
}

// Listen on the App's own Server even when its Screens show a paired Server.
export function PairedOperationRelay(props: RelayProps): null {
  const local = props.connections.get(ownServerId);

  const reply = useEffectEvent((request: PairedServerRequest) =>
    answerRequest(request, {
      servers: props.servers,
      peers: new Map(
        [...props.connections].map(([id, open]) => [id, peerOf(open)]),
      ),
    }),
  );

  useEffect(() => {
    if (!local || typeof globalThis.window?.argo?.links?.onOpen !== 'function')
      return;

    return keepSubscribed(local.connection, (ended) =>
      local.client.operations.pairedRequests.subscribe(undefined, {
        // A subscription that ends, stops or errors must be taken up again once the Connection is open.
        onError: ended,
        onComplete: ended,
        onStopped: ended,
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
      }),
    );
  }, [local]);

  const { connections, servers } = props;

  // Each paired Connection carries its Server's outcomes home; a changed list takes them up again.
  useEffect(() => {
    if (!local || typeof globalThis.window?.argo?.links?.onOpen !== 'function')
      return;

    const stops = servers.flatMap((held) => {
      const peer = held.serverDevice ? undefined : connections.get(held.id);

      return peer && peer !== local
        ? [carryOutcomes({ serverId: held.id, peer, local })]
        : [];
    });

    return (): void => {
      for (const stop of stops) stop();
    };
  }, [local, connections, servers]);

  return null;
}
