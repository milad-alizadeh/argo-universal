import { type UsageLimit, UsageLimitsSubject } from '@repo/contracts';
import { OperationRunRequest } from '@repo/contracts/operations/control';
import type { AppRouter } from '@repo/engine/router';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createTRPCClient,
  type Operation,
  type OperationLink,
  type TRPCClient,
  type TRPCLink,
} from '@trpc/client';
import { observable, type Observer } from '@trpc/server/observable';
import type { JSX } from 'react';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useUsageLimits } from '#features/agents';
import {
  type Connection,
  ConnectionContext,
  TRPCProvider,
} from '#features/connection';
import { composerStatus } from '#features/sessions';
import { ownServerId } from '#lib/product/server-scope';
import { SessionNewView } from '../../src/screens/sessions/$id/session-new-view';
import { readyNewSession } from '../../src/screens/sessions/$id/session-new-view.mocks';
import { createQueryClient } from '../query-client';

const noop = (): void => {};

const connection: Connection = {
  state: () => 'open',
  subscribe: () => noop,
  nextAttempt: () => Promise.resolve(),
  watch: noop,
  background: noop,
  foreground: noop,
  nudge: noop,
  networkChanged: noop,
  retry: noop,
  refuse: noop,
  stop: noop,
};

type Wire = Observer<
  { result: { type: 'data'; data: unknown } | { type: 'started' } },
  never
>;

export interface UsageLimitsFixture {
  queryClient: ReturnType<typeof createQueryClient>;
  client: TRPCClient<AppRouter>;
  // How many `agent.getUsage` runs for an Agent reached the Server.
  refreshes: (agent: string) => number;
  // The Server stores a fresh reading and streams it to every watching Device.
  push: (agent: string, limits: UsageLimit[]) => void;
}

const hour = 3_600_000;

// A Usage limit whose reset lies ahead of the real clock, as the Server reports it.
export const usageLimit = (
  limit: Pick<UsageLimit, 'id' | 'label' | 'window'> &
    Partial<Pick<UsageLimit, 'capacity' | 'model'>> & { used: number },
): UsageLimit => ({
  id: limit.id,
  label: limit.label,
  window: limit.window,
  ...(limit.model && { model: limit.model }),
  capacity: limit.capacity ?? 'available',
  measure: { kind: 'fraction', used: limit.used },
  resetsAt: new Date(Date.now() + 5 * hour).toISOString(),
  observed: 'snapshot',
  observedAt: new Date().toISOString(),
});

interface ServerState {
  refreshes: Map<string, number>;
  watchers: Map<string, Wire[]>;
  current: Map<string, UsageLimit[]>;
}

type Answer = { limits: UsageLimit[] } | { kind: 'result'; result: [] };

const answer = (wire: Wire, data: Answer): void => {
  wire.next({ result: { type: 'data', data } });
  wire.complete();
};

// The Agent a call is about: a Usage limits procedure names it, and so does the `agent.getUsage` run.
const agentOf = ({ path, input }: Operation): string =>
  UsageLimitsSubject.parse(
    path === 'operations.run' ? OperationRunRequest.parse(input).params : input,
  ).agent;

// How the Server answers each procedure the Usage limits use.
function handle(
  state: ServerState,
  { path, agent }: { path: string; agent: string },
  wire: Wire,
): void {
  if (path === 'agents.usageLimits')
    answer(wire, { limits: state.current.get(agent) ?? [] });

  if (path === 'operations.run') {
    state.refreshes.set(agent, (state.refreshes.get(agent) ?? 0) + 1);
    answer(wire, { kind: 'result', result: [] });
  }

  if (path === 'agents.usageLimitsChanges') {
    state.watchers.set(agent, [...(state.watchers.get(agent) ?? []), wire]);
    wire.next({ result: { type: 'started' } });
  }
}

// A Server that holds each Agent's stored Usage limits, streams its changes and counts the refreshes asked of it.
export function usageLimitsFixture(
  stored: Record<string, UsageLimit[]>,
): UsageLimitsFixture {
  const state: ServerState = {
    refreshes: new Map(),
    watchers: new Map(),
    current: new Map(Object.entries(stored)),
  };

  const forward: OperationLink<AppRouter> = ({
    op,
  }): ReturnType<OperationLink<AppRouter>> =>
    observable((wire: Wire): void =>
      handle(state, { path: op.path, agent: agentOf(op) }, wire),
    );

  const link: TRPCLink<AppRouter> = () => forward;
  const queryClient = createQueryClient(ownServerId);

  return {
    queryClient,
    client: createTRPCClient<AppRouter>({ links: [link] }),
    refreshes: (agent) => state.refreshes.get(agent) ?? 0,
    push: (agent, limits) => {
      state.current.set(agent, limits);

      for (const wire of state.watchers.get(agent) ?? [])
        wire.next({ result: { type: 'data', data: { limits } } });
    },
  };
}

const agentChoices = readyNewSession.agents;

function NewSessionWithUsage(): JSX.Element {
  const [chosen, setChosen] = useState(agentChoices[0]);
  const usageLimits = useUsageLimits(chosen && { agent: chosen.id });

  if (!chosen) throw new Error('Recorded mocks need an Agent.');
  const other = agentChoices.find(({ id }) => id !== chosen.id);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Switch Agent"
        onPress={() => setChosen(other)}
      >
        <Text>{chosen.name}</Text>
      </Pressable>
      <SessionNewView
        state="ready"
        {...readyNewSession}
        configuration={{ ...readyNewSession.configuration, agent: chosen }}
        status={composerStatus(null, undefined, usageLimits)}
      />
    </>
  );
}

// New Session as the Server's Usage limits reach it: the chosen Agent's, followed as the choice changes.
export function NewSessionUsagePreview({
  fixture,
}: {
  fixture: UsageLimitsFixture;
}): JSX.Element {
  return (
    <ConnectionContext.Provider value={connection}>
      <QueryClientProvider client={fixture.queryClient}>
        <TRPCProvider
          trpcClient={fixture.client}
          queryClient={fixture.queryClient}
          keyPrefix={ownServerId}
        >
          <NewSessionWithUsage />
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}

export const firstAgentId = agentChoices[0]?.id ?? '';

export const secondAgentId =
  agentChoices.find(({ id }) => id !== firstAgentId)?.id ?? '';
