import type { SessionUpdate } from '@repo/contracts';
import {
  type RenderCount,
  type RenderCounts,
  renderCounter,
} from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { Lexer } from 'marked';
import type * as React from 'react';
import { Profiler, useEffect, useState } from 'react';
import { expect, spyOn, waitFor } from 'storybook/test';
import { recordedAgentMessage } from '../../../../lib/product/feed-message.mocks';
import type { FeedView } from '../../view/feed-view';
import { keepUnchangedItems } from '../../view/keep-unchanged-items';
import { toFeedView } from '../../view/to-feed-view';
import { liveHeaderNow, workingHeader } from '../live-header/live-header.mocks';
import { Feed } from './feed';
import { feedScrollId, scrolledToEnd, settleWait } from './feed-reader.mocks';
import { longSnapshot, longTail } from './feed.mocks';
import { LiveHeaderMeasurement, LiveHeaderRow } from './live-header-row';
import { feedArgs } from './paged-feed.mocks';

const meta = {
  title: 'Tests/Feed/StreamingRenders',
  component: Feed,
  parameters: { screenPreview: true },
  args: feedArgs,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

const lastRow = longTail.at(-1);

if (!lastRow) throw new Error('Recorded catalog needs a Long Feed');

type FeedRowUpdate = RenderCount['updates'][number];

const streamedId = 'streamed-answer';

// The words streamed so far, as the Feed draws them.
const chunkWords = (chunks: number): string =>
  Array.from({ length: chunks }, (_unused, index) => `chunk${index}`).join(' ');

// Inline syntax ahead of the words, so the answer takes the lexer's path for a line that may hold an unfinished span; it draws as `code link`.
const answerText = (chunks: number): string =>
  `\`code\` [link](http://example.com) ${chunkWords(chunks)}`;

const drawnAnswer = (chunks: number): string =>
  `code link ${chunkWords(chunks)}`;

const answerAfter = (chunks: number): SessionUpdate => ({
  ...recordedAgentMessage('agent-1', 'edit-and-command'),
  id: streamedId,
  position: lastRow.position + 1,
  revision: longSnapshot.maxRevision + chunks,
  state: 'open',
  content: [{ type: 'text', text: answerText(chunks) }],
});

interface Stream {
  send: (() => void) | null;
  view: FeedView | null;
}

const stream: Stream = { send: null, view: null };

// What the Session's Feed store does with each chunk: a new view that keeps the items the chunk did not change.
function viewAfter(chunks: number): FeedView {
  const next = toFeedView([...longTail, answerAfter(chunks)], longSnapshot);
  stream.view = stream.view ? keepUnchangedItems(stream.view, next) : next;

  return stream.view;
}

const renders = renderCounter();

// The Long Feed with one answer that grows by a word each time the story sends a chunk.
function StreamingFeed(): React.JSX.Element {
  const [chunks, setChunks] = useState(1);
  useEffect(() => {
    stream.send = (): void => setChunks((sent) => sent + 1);

    return (): void => {
      stream.send = null;
      stream.view = null;
    };
  }, []);

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <Feed
        {...feedArgs}
        items={viewAfter(chunks).items}
        liveHeader={workingHeader}
        now={liveHeaderNow}
      />
    </Profiler>
  );
}

const sentChunks = 5;

const showsText = (props: FeedRowUpdate, text: string): boolean =>
  JSON.stringify(props).includes(text);

const isStreamed = (props: FeedRowUpdate): boolean =>
  showsText(props, streamedId);

// The live header's row is built new with the entries, so it draws with each chunk too.
const isLive = (props: FeedRowUpdate): boolean =>
  showsText(props, '"live_header"');

const rowsThatUpdated = (
  counts: RenderCounts,
  matches: (props: FeedRowUpdate) => boolean,
): FeedRowUpdate[] => (counts.FeedRow?.updates ?? []).filter(matches);

export const ChunkDrawsOnlyTheStreamedRowAndLiveHeader: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true), settleWait);
    await waitFor(() => expect(stream.send).not.toBeNull(), settleWait);
    await waitFor(() =>
      expect(canvasElement.textContent).toContain(drawnAnswer(1)),
    );
    const lex = spyOn(Lexer.prototype, 'lex');
    const lexed: number[] = [];

    const counts = await renders.during(canvasElement, async () => {
      for (let chunk = 2; chunk <= sentChunks + 1; chunk += 1) {
        lex.mockClear();
        stream.send?.();

        await waitFor(() =>
          expect(canvasElement.textContent).toContain(drawnAnswer(chunk)),
        );
        lexed.push(lex.mock.calls.length);
      }
    });

    lex.mockRestore();
    await expect(lexed).toEqual(Array.from({ length: sentChunks }, () => 1));

    await expect(rowsThatUpdated(counts, isStreamed)).toHaveLength(sentChunks);
    await expect(
      rowsThatUpdated(counts, (props) => !isStreamed(props) && !isLive(props)),
    ).toEqual([]);
  },
};

const closingHeader = (
  <LiveHeaderRow
    entry={{ type: 'live_header', liveHeader: workingHeader, closing: true }}
  />
);

function MeasurementBesideReply(): React.JSX.Element {
  const [appended, setAppended] = useState(false);

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <LiveHeaderMeasurement>
        {closingHeader}
        <button onClick={() => setAppended(true)}>Append to reply</button>
        <span>{appended ? 'First second' : 'First'}</span>
      </LiveHeaderMeasurement>
    </Profiler>
  );
}

export const ReplyAppendKeepsLiveHeaderMeasurementStable: Story = {
  render: () => <MeasurementBesideReply />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: 'Append to reply' }),
      );
      await canvas.findByText('First second');
    });

    await expect(counts.LiveHeaderRow?.updates ?? []).toHaveLength(0);
  },
};
