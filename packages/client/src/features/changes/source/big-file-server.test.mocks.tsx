import {
  SessionChangesInput,
  type SessionChangesOutput,
  SessionDiffInput,
  type SessionDiffOutput,
} from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createTRPCClient,
  type Operation,
  TRPCClientError,
  type TRPCLink,
} from '@trpc/client';
import { observable } from '@trpc/server/observable';
import {
  type JSX,
  type ReactNode,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button, View } from 'react-native';
import { ConnectionContext, TRPCProvider } from '#features/connection';
import { ownServerId } from '#lib/product/server-scope';
import { connectionOf } from '../../../../mocks/feed/connection-link';
import { ChangesFiles } from '../components/changes-files/changes-files';
import { initialChangesState } from '../state/changes-state';
import { type KeptViewedStore, keptViewed } from '../state/kept-viewed';
import { type HeldChanges, useChanges } from '../use-changes';
import { diffLinesPerPage } from './changes-source';

// One new file far longer than a page of its diff, as an Agent that writes a whole module leaves.
export const bigFile = '/repo/src/generated/schema.ts';

export const bigFileLines = 1_200;

// The file's last line, many pages past the first.
export const bigFileLastLine = `export const field${bigFileLines} = ${bigFileLines};`;

if (bigFileLines < diffLinesPerPage * 10)
  throw new Error('Recorded catalog needs a file of many diff pages');

const changesAnswer = (): SessionChangesOutput => ({
  mainBranch: 'main',
  summary: { files: 1, additions: bigFileLines, deletions: 0 },
  files: [
    {
      operation: 'add',
      path: bigFile,
      additions: bigFileLines,
      deletions: 0,
    },
  ],
  nextCursor: null,
});

// One page of an added file's patch, numbered from the cut as the Server pages it.
function patchPage(cursor: number, lines: number): string {
  const count = Math.min(lines, bigFileLines - cursor);

  return [
    `diff --git a${bigFile} b${bigFile}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b${bigFile}`,
    `@@ -0,0 +${cursor + 1},${count} @@`,
    ...Array.from(
      { length: count },
      (_, line) =>
        `+export const field${cursor + line + 1} = ${cursor + line + 1};`,
    ),
    '',
  ].join('\n');
}

function diffAnswer(input: SessionDiffInput): SessionDiffOutput {
  const cursor = input.cursor ?? 0;
  const lines = input.limit ?? bigFileLines;
  const next = cursor + lines;

  return {
    file: {
      operation: 'add',
      path: input.path,
      additions: bigFileLines,
      deletions: 0,
    },
    patch: { format: 'git_patch', text: patchPage(cursor, lines) },
    nextCursor: next < bigFileLines ? next : null,
  };
}

const branchesAnswer = { branches: [{ name: 'main', ref: 'refs/heads/main' }] };

// What one read answers: its name in the Server's log, and its data, which is none for a read the Server does not know.
interface Read {
  name: string;
  data?: object;
}

const changesRead = (): Read => ({
  name: 'session.changes',
  data: changesAnswer(),
});

const branchesRead = (): Read => ({
  name: 'session.listBranches',
  data: branchesAnswer,
});

const diffRead = (input: SessionDiffInput): Read => ({
  name: `session.diff:${input.cursor ?? 0}`,
  data: diffAnswer(input),
});

// The read's answer, each input parsed as the Server parses it, at the boundary.
function readOf(op: Operation): Read {
  if (op.path === 'session.diff')
    return diffRead(SessionDiffInput.parse(op.input));

  if (op.path === 'session.changes') {
    SessionChangesInput.parse(op.input);

    return changesRead();
  }

  if (op.path === 'session.listBranches') return branchesRead();

  return { name: op.path };
}

// What the Server was asked for, in order: each read's path and, for a diff, the cursor of its page.
interface BigFileServer {
  client: ReturnType<typeof createTRPCClient<AppRouter>>;
  reads: string[];
  waiting: Set<number>;
}

// A Server that answers each read a moment later, as one across a network does.
function bigFileServer(delayMs: number): BigFileServer {
  const reads: string[] = [];
  const waiting = new Set<number>();

  const link: TRPCLink<AppRouter> =
    () =>
    ({ op }) =>
      observable((observer) => {
        const answer = readOf(op);
        reads.push(answer.name);
        waiting.add(op.id);

        const timer = setTimeout(() => {
          waiting.delete(op.id);

          if (answer.data === undefined)
            observer.error(
              TRPCClientError.from(new Error(`Unanswered ${op.path}`)),
            );
          else {
            observer.next({ result: { data: answer.data } });
            observer.complete();
          }
        }, delayMs);

        return (): void => {
          waiting.delete(op.id);
          clearTimeout(timer);
        };
      });

  return {
    client: createTRPCClient<AppRouter>({ links: [link] }),
    reads,
    waiting,
  };
}

interface Story {
  client: QueryClient;
  server: BigFileServer;
}

let story: Story | undefined;

// A fresh cache, Server and Checkout for the next draw.
export function freshBigFile(delayMs = 20): void {
  story = { client: new QueryClient(), server: bigFileServer(delayMs) };
  revision = {};
}

function drawnStory(): Story {
  if (!story) throw new Error('Call freshBigFile before the story draws');

  return story;
}

// What the Server has done so far: every read in order, and how many it has still to answer.
export interface BigFileWork {
  reads: readonly string[];
  waiting: number;
}

export const bigFileWork = (): BigFileWork => {
  const { reads, waiting } = drawnStory().server;

  return { reads: [...reads], waiting: waiting.size };
};

const connection = connectionOf({ state: 'open', listeners: new Set() });

let revision = {};

const revisionReaders = new Set<() => void>();

// The Checkout may have changed, as when a Tool call settles: the open Changes read again.
export function checkoutChanged(): void {
  revision = {};

  for (const read of revisionReaders) read();
}

const watchRevision = (read: () => void): (() => void) => {
  revisionReaders.add(read);

  return (): void => void revisionReaders.delete(read);
};

// The Session page's held state and Device store, as the App gives them; a story may leave both out.
interface BigFileHold {
  held?: HeldChanges;
  kept?: KeptViewedStore;
}

function BigFileList({ held, kept }: BigFileHold): JSX.Element {
  const current = useSyncExternalStore(watchRevision, () => revision);

  const changes = useChanges(
    { sessionId: 'session-1', open: true, revision: current },
    held,
    kept,
  );

  return (
    <View className="h-175 w-full">
      <ChangesFiles {...changes} />
    </View>
  );
}

function BigFileProviders({ children }: { children: ReactNode }): JSX.Element {
  const [{ client, server }] = useState(drawnStory);

  return (
    <ConnectionContext.Provider value={connection}>
      <QueryClientProvider client={client}>
        <TRPCProvider
          trpcClient={server.client}
          queryClient={client}
          keyPrefix={ownServerId}
        >
          {children}
        </TRPCProvider>
      </QueryClientProvider>
    </ConnectionContext.Provider>
  );
}

// A Session's Changes of one long file, read from the Server as the App reads them.
export function BigFileStory(): JSX.Element {
  return (
    <BigFileProviders>
      <BigFileList />
    </BigFileProviders>
  );
}

// The list as the App holds it, its state new on each run. A run's marks come back from this Device's kept Viewed marks.
function BigFileRun(): JSX.Element {
  const held = useState(initialChangesState);

  return <BigFileList held={held} kept={keptViewed} />;
}

// Restarts the list as the App restarts: its state is new, and only what this Device kept is read back.
export function RestartableBigFileStory(): JSX.Element {
  const [run, restart] = useState(0);

  return (
    <BigFileProviders>
      <Button title="Restart the App" onPress={() => restart(run + 1)} />
      <BigFileRun key={run} />
    </BigFileProviders>
  );
}

// Forgets the Viewed marks this Device kept, as a new install would.
export function forgetKeptViewed(): void {
  for (const key of Object.keys(window.localStorage))
    if (key.startsWith('changes-viewed:')) window.localStorage.removeItem(key);
}
