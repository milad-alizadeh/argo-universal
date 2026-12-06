import type { SessionUpdate } from '@repo/contracts';
import { renderCounter } from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Profiler, useEffect, useState } from 'react';
import { expect, waitFor } from 'storybook/test';
import { toFeedView } from '#features/feed';
import { useChangesStory } from '../../../features/changes/view/changes-story.mocks';
import { HostedScaffoldMock } from '../../../features/frame/scaffold/hosted-scaffold.mocks';
import {
  recordedAgentMessage,
  recordedFeedMock,
} from '../../../lib/product/feed-message.mocks';
import { fewChanges, manyChanges } from './session-changes.test.mocks';
import { SessionDetailView } from './session-detail-view';
import { idleSession } from './session-detail-view.mocks';
import { SessionPageHeader } from './session-page-header';

const meta = {
  title: 'Tests/Screens/Sessions/Session/FrameStreamingRenders',
  parameters: { screenPreview: true },
  beforeEach: (): Promise<void> => settleLayout(1920),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const recording = recordedFeedMock('agent-2', 'markdown-answer');

const lastRow = recording.rows.at(-1);

if (!lastRow) throw new Error('Recorded catalog needs a Feed row');

const streamedId = 'streamed-answer';

const chunkWords = (chunks: number): string =>
  Array.from({ length: chunks }, (_unused, index) => `chunk${index}`).join(' ');

const answerAfter = (chunks: number): SessionUpdate => ({
  ...recordedAgentMessage('agent-1', 'edit-and-command'),
  id: streamedId,
  position: lastRow.position + 1,
  revision: recording.snapshot.maxRevision + chunks,
  state: 'open',
  content: [{ type: 'text', text: chunkWords(chunks) }],
});

const feedAfter = (chunks: number): typeof idleSession.feed => ({
  ...idleSession.feed,
  items: toFeedView(
    [...recording.rows, answerAfter(chunks)],
    recording.snapshot,
  ).items,
});

const renders = renderCounter();

interface Stream {
  send: (() => void) | null;
  edit: (() => void) | null;
}

const stream: Stream = { send: null, edit: null };

const renamedTitle = 'Renamed while the reply streams';

const renamedHeader = { ...idleSession.header, title: renamedTitle };

// What the page hooks hand the view while a reply streams: the Feed is new with each chunk, every other source is the same.
function StreamingPage(): React.JSX.Element {
  const [chunks, setChunks] = useState(1);
  const [edited, setEdited] = useState(false);
  const [few] = useState(useChangesStory(fewChanges));
  const [many] = useState(useChangesStory(manyChanges));
  useEffect(() => {
    stream.send = (): void => setChunks((sent) => sent + 1);
    stream.edit = (): void => setEdited(true);

    return (): void => {
      stream.send = null;
      stream.edit = null;
    };
  }, []);

  return (
    <SessionDetailView
      state="open"
      {...idleSession}
      header={edited ? renamedHeader : idleSession.header}
      changes={edited ? many : few}
      feed={feedAfter(chunks)}
      drawHeader={(page) => <SessionPageHeader page={page} />}
    />
  );
}

// The Frame around the page, as the App's: the page is its child, so a chunk reaches the Frame only through what the page claims.
const streamingFrame = (
  <Profiler id={renders.id} onRender={renders.onRender}>
    <HostedScaffoldMock>
      <StreamingPage />
    </HostedScaffoldMock>
  </Profiler>
);

const sentChunks = 4;

// The Frame holds what the page claims for its title, Workbench and Inspector. A chunk changes none of that, so the Frame draws nothing again.
export const ChunkLeavesTheFrameAlone: Story = {
  render: () => streamingFrame,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(stream.send).not.toBeNull());
    await waitFor(() =>
      expect(canvasElement.textContent).toContain(chunkWords(1)),
    );

    const counts = await renders.during(canvasElement, async () => {
      for (let chunk = 2; chunk <= sentChunks + 1; chunk += 1) {
        stream.send?.();
        await waitFor(() =>
          expect(canvasElement.textContent).toContain(chunkWords(chunk)),
        );
      }
    });

    for (const frame of ['HostedScaffoldMock', 'Scaffold', 'Rail'])
      await expect({
        [frame]: counts[frame]?.updates.length ?? 0,
      }).toEqual({ [frame]: 0 });
  },
};

const openChanges = { name: 'Open Changes overview' };

// A Session that changes while its reply streams still draws the change: the title, the Workbench's Changes and the open Inspector follow.
export const GenuineChangesStillReachTheFrame: Story = {
  render: () => streamingFrame,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitFor(() => expect(stream.edit).not.toBeNull());
    await userEvent.click(await canvas.findByRole('button', openChanges));
    await expect(canvas.queryByText(/module-1/)).toBeNull();

    stream.send?.();
    stream.edit?.();

    await waitFor(() =>
      expect(canvasElement.textContent).toContain(renamedTitle),
    );
    await waitFor(() =>
      expect(canvasElement.textContent).toContain('module-1'),
    );
  },
};
