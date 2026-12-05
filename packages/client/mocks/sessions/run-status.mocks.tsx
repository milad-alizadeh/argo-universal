import type { RunStatusResult } from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient, type TRPCClient, type TRPCLink } from '@trpc/client';
import { observable } from '@trpc/server/observable';
import { useEffect, useState, type JSX } from 'react';
import { Button, Text } from 'react-native';
import { z } from 'zod';
import { ConnectionContext, TRPCProvider } from '#features/connection';
import { useSessionRuns } from '../../src/screens/sessions/$id/use-session-runs';
import { connectionOf } from '../feed/connection-link';

function snapshot(name: string): RunStatusResult {
  return {
    configurations: [
      {
        name,
        command: 'pnpm dev',
        status: 'stopped',
        port: null,
        url: null,
        exitCode: null,
        startedAt: null,
      },
    ],
    shells: [{ id: name, name: `${name} shell`, cwd: '/checkout' }],
  };
}

const RunSubject = z.object({ sessionId: z.string() });

type Receive = (status: RunStatusResult) => void;

interface RunServer {
  client: TRPCClient<AppRouter>;
  replace: (name: string) => void;
  hold: () => void;
  subscriptions: () => number;
}

function runServer(): RunServer {
  const receivers = new Set<Receive>();

  let held = false;

  const link: TRPCLink<AppRouter> =
    () =>
    ({ op }) =>
      observable((observer) => {
        const send: Receive = (data) =>
          observer.next({ result: { type: 'data', data } });

        receivers.add(send);

        const subject = RunSubject.parse(op.input);

        if (!held) send(snapshot(subject.sessionId === 'B' ? 'worker' : 'web'));

        return (): void => {
          receivers.delete(send);
        };
      });

  const client = createTRPCClient<AppRouter>({ links: [link] });

  return {
    client,
    subscriptions: () => receivers.size,
    hold: () => {
      held = true;
    },
    replace: (name: string): void => {
      for (const receive of receivers) receive(snapshot(name));
    },
  };
}

const connection = connectionOf({ state: 'open', listeners: new Set() });

type ObserverName = 'First' | 'Second';

type RunCommit = Record<ObserverName, string[]>;

function RunObserver({
  name,
  commits,
  session = 'same-session',
}: {
  name: ObserverName;
  session?: string;
  commits: RunCommit;
}): JSX.Element {
  const { runs, shells } = useSessionRuns(session, true);
  const label = [runs[0]?.name, shells?.[0]?.name].join(' and ');

  useEffect(() => {
    if (runs.length) commits[name].push(label);
  }, [commits, label, name, runs]);

  return (
    <Text>
      {name}: {label}
    </Text>
  );
}

interface RunStatusFixture {
  server: RunServer;
  cache: QueryClient;
  commits: RunCommit;
}

export function runStatusFixture(): RunStatusFixture {
  return {
    server: runServer(),
    cache: new QueryClient(),
    commits: { First: [], Second: [] } satisfies RunCommit,
  };
}

export function RunStatusPreview({
  data,
  switchable,
}: {
  data: RunStatusFixture;
  switchable?: boolean;
}): JSX.Element {
  const [session, setSession] = useState('A');

  return (
    <ConnectionContext.Provider value={connection}>
      <QueryClientProvider client={data.cache}>
        <TRPCProvider
          keyPrefix="paired-server"
          trpcClient={data.server.client}
          queryClient={data.cache}
        >
          {switchable ? (
            <>
              <Button
                title={`Show Session ${session === 'A' ? 'B' : 'A'}`}
                onPress={() => setSession(session === 'A' ? 'B' : 'A')}
              />
              <RunObserver
                key={session}
                name="First"
                commits={data.commits}
                session={session}
              />
            </>
          ) : (
            <>
              <RunObserver name="First" commits={data.commits} />
              <RunObserver name="Second" commits={data.commits} />
            </>
          )}
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}
