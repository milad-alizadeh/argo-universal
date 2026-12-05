import type { SessionListOutput } from '@repo/contracts';
import type {
  DeclaredItems,
  SessionWorkbenchCard,
} from '@repo/contracts/plugins/declared-slots';
import {
  type DrawAnswer,
  DrawRequest,
  treeAnswer,
} from '@repo/contracts/plugins/page-draw';
import {
  drawsNothing,
  emptyPage,
} from '@repo/contracts/plugins/wire-empty-page';
import type { AppRouter } from '@repo/engine/router';
import { sessionRows } from '@repo/mocks/app';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient, type TRPCLink } from '@trpc/client';
import { observable } from '@trpc/server/observable';
import { type ReactElement, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { TRPCProvider } from '#features/connection';
import { usePluginPageRoot } from '#features/plugins';
import { useSessionPanels } from '#features/sessions';
import { FrameSessionMemoryProvider } from '#lib/product/frame-session-memory';
import { ownServerId } from '#lib/product/server-scope';
import { pluginCardKey } from '../../src/screens/sessions/$id/sections/plugin-card-section';
import { LiveWorkbenchPreview } from '../../src/screens/settings/plugins/slots/$id/session-workbench-preview';

const card = {
  id: 'notes',
  title: 'Notes',
  icon: { sf: 'note.text' },
  page: '/notes',
} satisfies SessionWorkbenchCard;

const opening = {
  pluginId: 'notes',
  path: card.page,
  sessionId: 'previewed-session',
  projectId: 'project',
};

const tab = pluginCardKey(opening.pluginId, card.id);

const allVisible = { shows: (): boolean => true };

function EmptyPreview(): ReactElement {
  const root = usePluginPageRoot(opening);

  return (
    <>
      <LiveWorkbenchPreview visibility={allVisible} />
      {root && drawsNothing(root) && <Text>Preview answered empty</Text>}
    </>
  );
}

function SessionTab({
  showPreview,
}: {
  showPreview: () => void;
}): ReactElement {
  const panels = useSessionPanels([tab], opening.sessionId);

  return (
    <>
      <Text>
        {panels.state.shown ? 'Session tab open' : 'Session tab closed'}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => panels.select(tab)}>
        <Text>Open Notes tab</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={showPreview}>
        <Text>Preview Workbench</Text>
      </Pressable>
    </>
  );
}

function PreviewVisit(): ReactElement {
  const [preview, showPreview] = useState(false);

  return preview ? (
    <>
      <EmptyPreview />
      <Pressable accessibilityRole="button" onPress={() => showPreview(false)}>
        <Text>Revisit Session</Text>
      </Pressable>
    </>
  ) : (
    <SessionTab showPreview={() => showPreview(true)} />
  );
}

const latest = {
  ...sessionRows.idle,
  sessionId: opening.sessionId,
  projectId: opening.projectId,
};

function answerFor(
  path: string,
  known: string | undefined,
): SessionListOutput | DeclaredItems | DrawAnswer {
  switch (path) {
    case 'session.list':
      return { sessions: [latest], nextCursor: null };
    case 'plugins.declared':
      return [{ pluginId: opening.pluginId, item: card }];
    case 'plugins.draw':
      return {
        ...treeAnswer(emptyPage(), undefined, known),
        pages: 0,
      };
    default:
      throw new Error(`The Workbench fixture does not answer ${path}`);
  }
}

const previewLink: TRPCLink<AppRouter> =
  () =>
  ({ op }) =>
    observable((observer) => {
      const known =
        op.path === 'plugins.draw'
          ? DrawRequest.parse(op.input).known
          : undefined;

      observer.next({ result: { data: answerFor(op.path, known) } });
      observer.complete();
    });

export function RememberedWorkbenchTab(): ReactElement {
  const [queryClient] = useState(() => new QueryClient());

  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({ links: [previewLink] }),
  );

  return (
    <FrameSessionMemoryProvider>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider
          trpcClient={trpcClient}
          queryClient={queryClient}
          keyPrefix={ownServerId}
        >
          <PreviewVisit />
        </TRPCProvider>
      </QueryClientProvider>
    </FrameSessionMemoryProvider>
  );
}
