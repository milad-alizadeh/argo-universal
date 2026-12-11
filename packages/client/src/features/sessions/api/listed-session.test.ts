import type {
  SessionInfo,
  SessionListInput,
  SessionListOutput,
} from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { sessionRows } from '@repo/mocks/app';
import { type InfiniteData, QueryClient } from '@tanstack/react-query';
import { createTRPCClient } from '@trpc/client';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { expect, it } from 'vitest';
import type { TRPC } from '#features/connection';
import { listedSession } from './listed-session';

const proxyFor = (serverId: string): TRPC =>
  createTRPCOptionsProxy<AppRouter, { keyPrefix: true }>({
    client: createTRPCClient<AppRouter>({ links: [] }),
    queryClient: new QueryClient(),
    keyPrefix: serverId,
  });

const studio = proxyFor('studio');

const session = (sessionId: string, title: string): SessionInfo => ({
  ...sessionRows.idle,
  sessionId,
  title,
});

function holdPages(
  client: QueryClient,
  trpc: TRPC,
  input: SessionListInput,
  ...pages: SessionInfo[][]
): void {
  const data: InfiniteData<SessionListOutput, string | null> = {
    pages: pages.map((sessions) => ({ sessions, nextCursor: null })),
    pageParams: pages.map(() => null),
  };

  client.setQueryData(trpc.session.list.infiniteQueryKey(input), data);
}

it('finds the row a Sessions list holds for a Session, on any loaded page', () => {
  const client = new QueryClient();

  holdPages(
    client,
    studio,
    {},
    [session('a', 'First')],
    [session('b', 'Fix the failing build')],
  );

  expect(
    listedSession(client, studio.session.list.pathFilter(), 'b')?.title,
  ).toBe('Fix the failing build');
});

it('finds a row in a plain list read, such as a Plugin row', () => {
  const client = new QueryClient();

  const plain: SessionListOutput = {
    sessions: [session('c', 'Plugin row')],
    nextCursor: null,
  };

  client.setQueryData(studio.session.list.queryKey({ archived: false }), plain);

  expect(
    listedSession(client, studio.session.list.pathFilter(), 'c')?.title,
  ).toBe('Plugin row');
});

it("reads only its own Server's lists", () => {
  const client = new QueryClient();
  const other = proxyFor('laptop');

  holdPages(client, other, {}, [session('a', 'On the laptop')]);

  expect(
    listedSession(client, studio.session.list.pathFilter(), 'a'),
  ).toBeUndefined();
});
