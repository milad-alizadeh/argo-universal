import { SessionDiffInput, type SessionDiffOutput } from '@repo/contracts';
import type { AppRouter } from '@repo/engine/router';
import {
  QueryClient,
  QueryClientProvider,
  type QueryCacheNotifyEvent,
} from '@tanstack/react-query';
import { createTRPCClient, TRPCClientError, type TRPCLink } from '@trpc/client';
import { observable } from '@trpc/server/observable';
import { type JSX, useMemo, useState } from 'react';
import { View } from 'react-native';
import { TRPCProvider } from '#features/connection';
import { ownServerId } from '#lib/product/server-scope';
import { ChangesFiles } from '../components/changes-files/changes-files';
import { initialChangesState, setOpen } from '../state/changes-state';
import type { ChangesComparison } from '../view/changes-comparison';
import type { ChangedFile, ChangesViewProps } from '../view/changes-view-props';
import type { ChangesQuery } from './changes-source';
import { useServerDiffs } from './use-server-diffs';

// A Checkout of this many changed files, as a long Agent run leaves: every one opens with its first diff page.
export const changedFileCount = 250;

// Every tenth file is long, so its diff arrives in several pages.
const longEvery = 10;

const shortLines = 6;

const longLines = 400;

const pageLines = 80;

export const filePath = (index: number): string =>
  `/repo/src/module-${String(index + 1).padStart(3, '0')}/index.ts`;

export const firstFile = filePath(0);

// A short file on screen below a long one, so a fold moves every row after it.
export const shortFileOnScreen = filePath(2);

const linesOf = (index: number): number =>
  index % longEvery === 0 ? longLines : shortLines;

const files: ChangedFile[] = Array.from(
  { length: changedFileCount },
  (_, index) => ({
    path: filePath(index),
    operation: 'modify',
    added: linesOf(index),
    removed: linesOf(index),
  }),
);

if (
  files.length !== changedFileCount ||
  files[0]?.path !== firstFile ||
  linesOf(0) !== longLines ||
  linesOf(2) !== shortLines
)
  throw new Error('Recorded catalog needs the files the assertions name');

// One page of a file's patch: a hunk of removed and added lines, as `git diff` prints it.
function patchPage(path: string, lines: number, cursor: number): string {
  const count = Math.min(pageLines, lines - cursor);

  const removed = Array.from(
    { length: count },
    (_, line) => `-const old${cursor + line} = ${cursor + line};`,
  );

  const added = Array.from(
    { length: count },
    (_, line) => `+const value${cursor + line} = ${cursor + line};`,
  );

  return [
    `diff --git a${path} b${path}`,
    `--- a${path}`,
    `+++ b${path}`,
    `@@ -${cursor + 1},${count} +${cursor + 1},${count} @@`,
    ...removed,
    ...added,
    '',
  ].join('\n');
}

function diffAnswer(input: SessionDiffInput): SessionDiffOutput {
  const index = files.findIndex((file) => file.path === input.path);
  const lines = linesOf(index);
  const cursor = input.cursor ?? 0;
  const next = cursor + pageLines;

  return {
    file: {
      operation: 'modify',
      path: input.path,
      additions: lines,
      deletions: lines,
    },
    patch: {
      format: 'git_patch',
      text: patchPage(input.path, lines, cursor),
    },
    nextCursor: next < lines ? next : null,
  };
}

// A Server that answers every diff page at once and records the path of each page it was asked for.
export interface DiffServer {
  client: ReturnType<typeof createTRPCClient<AppRouter>>;
  reads: string[];
}

function diffServer(): DiffServer {
  const reads: string[] = [];

  const link: TRPCLink<AppRouter> =
    () =>
    ({ op }) =>
      observable((observer) => {
        if (op.path !== 'session.diff') {
          observer.error(
            TRPCClientError.from(new Error(`Unanswered ${op.path}`)),
          );

          return;
        }

        const input = SessionDiffInput.parse(op.input);

        reads.push(input.path);
        observer.next({ result: { data: diffAnswer(input) } });
        observer.complete();
      });

  return { client: createTRPCClient<AppRouter>({ links: [link] }), reads };
}

// One story's cache and Server, made fresh before it draws.
interface Story {
  client: QueryClient;
  server: DiffServer;
  observersAdded: number;
}

let story: Story | undefined;

// A fresh cache and Server for the next draw, which counts each diff observer a read starts.
export function freshServerChanges(): void {
  const client = new QueryClient();
  const next: Story = { client, server: diffServer(), observersAdded: 0 };

  client.getQueryCache().subscribe((event: QueryCacheNotifyEvent) => {
    if (event.type === 'observerAdded') next.observersAdded += 1;
  });
  story = next;
}

function drawnStory(): Story {
  if (!story) throw new Error('Call freshServerChanges before the story draws');

  return story;
}

// What the story's cache and Server have done so far: each diff observer started and each page's path, in order.
export interface ServerWork {
  observersAdded: number;
  reads: readonly string[];
}

export const serverWork = (): ServerWork => {
  const { observersAdded, server } = drawnStory();

  return { observersAdded, reads: [...server.reads] };
};

const comparison: ChangesComparison = initialChangesState.comparison;

const query: ChangesQuery = {
  sessionId: 'session-1',
  open: true,
  comparison: 'main',
};

const ignore = (): void => {};

const branches = { names: ['main'] };

const noneViewed: readonly string[] = [];

const toggled = (
  folded: readonly string[],
  path: string,
  open: boolean,
): readonly string[] =>
  setOpen({ ...initialChangesState, folded }, path, open).folded;

// The phone's Changes list as the App wires it: diffs read through the Server for the files left open.
function ServerChangesList(): JSX.Element {
  const [folded, update] = useState<readonly string[]>([]);

  // Stable as the App's actions are: only the folds change from one press to the next.
  const actions = useMemo(
    (): Pick<ChangesViewProps, 'onOpenChange' | 'useDiffs'> => ({
      onOpenChange: (path, open): void =>
        update((last) => toggled(last, path, open)),
      useDiffs: (paths): ReturnType<typeof useServerDiffs> =>
        useServerDiffs(query, paths),
    }),
    [],
  );

  const props: ChangesViewProps = {
    comparison,
    mainBranch: 'main',
    branches,
    onComparisonChange: ignore,
    files,
    viewed: noneViewed,
    onViewedChange: ignore,
    folded,
    ...actions,
  };

  return (
    <View className="h-175 w-full">
      <ChangesFiles {...props} />
    </View>
  );
}

export function ServerChangesStory(): JSX.Element {
  const [{ client, server }] = useState(drawnStory);

  return (
    <QueryClientProvider client={client}>
      <TRPCProvider
        trpcClient={server.client}
        queryClient={client}
        keyPrefix={ownServerId}
      >
        <ServerChangesList />
      </TRPCProvider>
    </QueryClientProvider>
  );
}
