import type { SessionUpdate } from '@repo/contracts';
import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import {
  type RenderCounts,
  renderCounter,
} from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Profiler, useEffect, useState } from 'react';
import {
  expect,
  type MockInstance,
  spyOn,
  waitFor,
  type within,
} from 'storybook/test';
import { recordedAgentMessage } from '../../../../lib/product/feed-message.mocks';
import type { FeedView } from '../../view/feed-view';
import { keepUnchangedItems } from '../../view/keep-unchanged-items';
import { toFeedView } from '../../view/to-feed-view';
import { liveHeaderNow, workingHeader } from '../live-header/live-header.mocks';
import { Feed } from './feed';
import {
  afterTwoFrames,
  feedScrollId,
  markSettledMiddleOfView,
  scrollAwayFromEnd,
  scrolledToEnd,
  settleWait,
} from './feed-reader.mocks';
import { longSnapshot, longTail } from './feed.mocks';
import { feedArgs } from './paged-feed.mocks';

// Every glide is one browser animation of the frame's transform. Restored after each story, even one that fails.
let animate: MockInstance<Element['animate']> | null = null;

function watchAnimations(): () => void {
  const spy = spyOn(Element.prototype, 'animate');
  animate = spy;

  return (): void => {
    spy.mockRestore();
    animate = null;
  };
}

const meta = {
  title: 'Tests/Feed/Glide',
  component: Feed,
  parameters: { screenPreview: true },
  args: feedArgs,
  beforeEach: watchAnimations,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

const lastRow = longTail.at(-1);

if (!lastRow) throw new Error('Recorded catalog needs a Long Feed');

const paragraph = (index: number): string => `Paragraph ${index} of it.`;

// Each chunk is a paragraph of its own, so each one makes the answer taller.
const answerText = (chunks: number): string =>
  Array.from({ length: chunks }, (_unused, index) => paragraph(index)).join(
    '\n\n',
  );

const answerAfter = (chunks: number): SessionUpdate => ({
  ...recordedAgentMessage('agent-1', 'edit-and-command'),
  id: 'gliding-answer',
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
function viewAfter(chunks: number, withHistory: boolean): FeedView {
  const history = withHistory ? longTail : [];
  const next = toFeedView([...history, answerAfter(chunks)], longSnapshot);
  stream.view = stream.view ? keepUnchangedItems(stream.view, next) : next;

  return stream.view;
}

const renders = renderCounter();

// The Long Feed with one answer that grows by a paragraph each time the story sends a chunk.
function StreamingFeed({
  withHistory = true,
}: {
  withHistory?: boolean;
}): React.JSX.Element {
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
        items={viewAfter(chunks, withHistory).items}
        liveHeader={workingHeader}
        now={liveHeaderNow}
      />
    </Profiler>
  );
}

type Canvas = ReturnType<typeof within>;

interface Reader {
  scroll: HTMLElement;
  // The glides the Feed's frame has played since the reader opened the Feed.
  glides: () => number;
}

// The Feed open at its end with the answer's first paragraph drawn, and a count of the glides from here on.
async function openAtEnd(canvas: Canvas, root: HTMLElement): Promise<Reader> {
  await settleLayout('wide');
  const scroll = await canvas.findByTestId(feedScrollId);
  await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true), settleWait);
  await waitFor(() => expect(stream.send).not.toBeNull(), settleWait);
  await canvas.findByText(paragraph(0));
  const frame = root.querySelector('.feed-scrollbar');
  animate?.mockClear();

  return {
    scroll,
    glides: () =>
      animate?.mock.contexts.filter((element) => element === frame).length ?? 0,
  };
}

async function sendChunk(canvas: Canvas, chunk: number): Promise<void> {
  stream.send?.();
  await canvas.findByText(paragraph(chunk));
}

// A glide starts from the list's own scroll, a frame or two after the chunk draws.
const glided = (reader: Reader, glides: number): Promise<void> =>
  waitFor(() => expect(reader.glides()).toBe(glides), settleWait);

// How long a row is watched after a chunk: the glide's length and a few frames more.
const watchMilliseconds = 500;

interface Moves {
  // The furthest one frame moved the row down, against the follow.
  down: number;
  // The furthest one frame moved it up, and how far it moved up in all.
  biggestUp: number;
  up: number;
}

// Where a row above the answer is on every frame while a chunk arrives and the Feed follows it.
async function movesDuring(row: Element, send: () => void): Promise<Moves> {
  const moves: Moves = { down: 0, biggestUp: 0, up: 0 };
  let top = row.getBoundingClientRect().top;
  const until = performance.now() + watchMilliseconds;
  send();

  while (performance.now() < until) {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    const now = row.getBoundingClientRect().top;
    const moved = now - top;
    top = now;
    moves.down = Math.max(moves.down, moved);
    moves.biggestUp = Math.max(moves.biggestUp, -moved);
    moves.up += Math.max(0, -moved);
  }

  return moves;
}

const feedRowUpdates = (counts: RenderCounts): number =>
  counts.FeedRow?.updates.length ?? 0;

export const AGrowingAnswerGlidesOncePerChunkAndStaysAtTheEnd: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement }) => {
    const reader = await openAtEnd(canvas, canvasElement);

    const counts = await renders.during(canvasElement, async () => {
      await sendChunk(canvas, 1);
      await glided(reader, 1);
      await sendChunk(canvas, 2);
      await glided(reader, 2);
    });

    // The list followed its end at once, as it does without the glide.
    await waitFor(() => expect(scrolledToEnd(reader.scroll)).toBe(true));
    // A glide is the browser's: each chunk drew only the answer's row.
    await expect(feedRowUpdates(counts)).toBe(2);
  },
};

async function expectGlidedMovement(moves: Moves): Promise<void> {
  await expect(moves.up).toBeGreaterThan(1);
  await expect(moves.down).toBeLessThan(1);
  await expect(moves.biggestUp).toBeLessThan(moves.up / 2);
}

export const TheTextAboveAGrowingAnswerOnlyMovesUpAndInSteps: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement }) => {
    const { scroll } = await openAtEnd(canvas, canvasElement);
    const { element } = await markSettledMiddleOfView(scroll);

    const moves = await movesDuring(element, () => stream.send?.());

    await canvas.findByText(paragraph(1));
    await expectGlidedMovement(moves);
  },
};

const measurementHeight = 80;

const spaceBeforeOverflow = 14;

export const TheFirstOverflowGlides: Story = {
  render: () => (
    <div
      data-testid="short-feed"
      style={{ height: measurementHeight, display: 'flex' }}
    >
      <StreamingFeed withHistory={false} />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const { scroll } = await openAtEnd(canvas, canvasElement);
    const firstParagraph = await canvas.findByText(paragraph(0));

    // Measure in the already-constrained Feed before resizing it to fit the first paragraph.
    await waitFor(() =>
      expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight),
    );
    const fittedHeight = scroll.scrollHeight + spaceBeforeOverflow;
    canvas.getByTestId('short-feed').style.height = `${fittedHeight}px`;

    await waitFor(async () => {
      await expect(scroll.clientHeight).toBe(fittedHeight);
      await expect(scroll.scrollTop).toBe(0);
    });
    await afterTwoFrames();

    const moves = await movesDuring(firstParagraph, () => stream.send?.());

    await canvas.findByText(paragraph(1));
    await expect(scroll.scrollTop).toBeGreaterThan(0);
    await expectGlidedMovement(moves);
  },
};

export const AReaderAwayFromTheEndSeesNoGlide: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement }) => {
    const reader = await openAtEnd(canvas, canvasElement);
    await scrollAwayFromEnd(canvas, reader.scroll);

    // The answer may be out of the rows the list holds now, so the chunk is given its commit and a frame to draw.
    stream.send?.();
    await afterTwoFrames();
    await afterTwoFrames();

    await expect(reader.glides()).toBe(0);
  },
};

export const TheFirstChunkAfterJumpingToLatestGlides: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const reader = await openAtEnd(canvas, canvasElement);
    await scrollAwayFromEnd(canvas, reader.scroll);
    const jump = canvas.getByRole('button', { name: 'Jump to latest' });

    await userEvent.click(jump);
    await waitFor(() => expect(scrolledToEnd(reader.scroll)).toBe(true));
    await waitFor(() => expect(jump).not.toBeInTheDocument());
    const firstParagraph = await canvas.findByText(paragraph(0));
    await afterTwoFrames();

    const moves = await movesDuring(firstParagraph, () => stream.send?.());

    await canvas.findByText(paragraph(1));
    await expectGlidedMovement(moves);
  },
};

export const ReducedMotionNeverGlides: Story = {
  render: () => <StreamingFeed />,
  play: async ({ mount, canvasElement }) => {
    const restoreMotion = await reduceMotion();

    try {
      const canvas = await mount();
      const reader = await openAtEnd(canvas, canvasElement);
      await sendChunk(canvas, 1);

      // The list still follows at once, and the frames after its scroll bring no glide.
      await waitFor(() => expect(scrolledToEnd(reader.scroll)).toBe(true));
      await afterTwoFrames();
      await expect(reader.glides()).toBe(0);
    } finally {
      await restoreMotion();
    }
  },
};
