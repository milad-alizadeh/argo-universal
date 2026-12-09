import type { ConversationPartial, SessionUpdate } from '@repo/contracts';
import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import {
  type RenderCounts,
  renderCounter,
} from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { wholeText } from '@repo/kit/mocks/whole-text';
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
  FirstOverflowReplayFeed,
  replayParagraph as paragraph,
} from './feed-first-overflow.mocks';
import { glideMilliseconds } from './feed-glide';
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

const { sessionId } = lastRow;

// Each chunk is a paragraph of its own, so each one makes the answer taller.
const answerText = (chunks: number): string =>
  Array.from({ length: chunks }, (_unused, index) => paragraph(index)).join(
    '\n\n',
  );

const answerAfter = (chunks: number, finished: boolean): SessionUpdate => ({
  ...recordedAgentMessage('agent-1', 'edit-and-command'),
  id: 'gliding-answer',
  position: lastRow.position + 1,
  revision: longSnapshot.maxRevision + chunks,
  state: finished ? 'settled' : 'open',
  content: [{ type: 'text', text: answerText(chunks) }],
});

interface Stream {
  send: (() => void) | null;
  // Sends the last chunk in the update that finishes the answer, as an Agent's last chunk arrives.
  finish: (() => void) | null;
  view: FeedView | null;
}

const stream: Stream = { send: null, finish: null, view: null };

// What the Session's Feed store does with each chunk: a new view that keeps the items the chunk did not change.
function viewAfter(chunks: number, finished: boolean): FeedView {
  const next = toFeedView(
    [...longTail, answerAfter(chunks, finished)],
    longSnapshot,
  );

  stream.view = stream.view ? keepUnchangedItems(stream.view, next) : next;

  return stream.view;
}

const renders = renderCounter();

// The Long Feed with one answer that grows by a paragraph each time the story sends a chunk.
function StreamingFeed({
  partials,
}: {
  partials?: readonly ConversationPartial[];
}): React.JSX.Element {
  const [chunks, setChunks] = useState(1);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    stream.send = (): void => setChunks((sent) => sent + 1);
    stream.finish = (): void => {
      setChunks((sent) => sent + 1);
      setFinished(true);
    };

    return (): void => {
      stream.send = null;
      stream.finish = null;
      stream.view = null;
    };
  }, []);

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <Feed
        {...feedArgs}
        {...(partials && { sessionId, partials })}
        items={viewAfter(chunks, finished).items}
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
  await canvas.findByText(wholeText(paragraph(0)));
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
  await canvas.findByText(wholeText(paragraph(chunk)));
}

// A glide starts from the list's own scroll, a frame or two after the chunk draws.
const glided = (reader: Reader, glides: number): Promise<void> =>
  waitFor(() => expect(reader.glides()).toBe(glides), settleWait);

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

// Seek the browser's actual transform without depending on the runner delivering a frame on time.
function holdFrameGlide(frame: Element): void {
  animate?.mockImplementation(function (this: Element, keyframes, options) {
    const effect = new KeyframeEffect(this, keyframes, options);
    const animation = new Animation(effect, this.ownerDocument.timeline);

    if (this === frame) {
      animation.pause();
      animation.currentTime = 0;
    } else animation.play();

    return animation;
  });
}

async function expectGlide(
  scroll: HTMLElement,
  anchor: Element,
  grow: () => Promise<void>,
): Promise<void> {
  const frame = scroll.closest('.feed-scrollbar');

  if (!frame) throw new Error('The Feed has no glide frame');

  holdFrameGlide(frame);
  const before = anchor.getBoundingClientRect().top;
  const scrollBefore = scroll.scrollTop;
  await grow();
  await waitFor(() => expect(scroll.scrollTop).toBeGreaterThan(scrollBefore));
  const [glide] = frame.getAnimations();

  if (!glide) throw new Error('The answer grew without starting a glide');

  const compensated = anchor.getBoundingClientRect().top;
  glide.currentTime = glideMilliseconds / 2;
  const midway = anchor.getBoundingClientRect().top;
  glide.finish();
  const settled = anchor.getBoundingClientRect().top;

  await expect(compensated).toBeCloseTo(before, 0);
  await expect(midway).toBeLessThan(compensated);
  await expect(midway).toBeGreaterThan(settled);
  await expect(before - settled).toBeCloseTo(
    scroll.scrollTop - scrollBefore,
    0,
  );
}

export const TheTextAboveAGrowingAnswerOnlyMovesUpAndInSteps: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement }) => {
    const { scroll } = await openAtEnd(canvas, canvasElement);
    const { element } = await markSettledMiddleOfView(scroll);

    await expectGlide(scroll, element, () => sendChunk(canvas, 1));
  },
};

const paragraphsBeforeOverflow = 16;

export const TheFirstOverflowGlides: Story = {
  render: () => (
    <FirstOverflowReplayFeed initialParagraphs={paragraphsBeforeOverflow} />
  ),
  play: async ({ canvas }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId(feedScrollId);
    const firstParagraph = await canvas.findByText(wholeText(paragraph(0)));

    // The mounted Feed fits the answer until the next paragraph forces its first scroll.
    await canvas.findByText(wholeText(paragraph(paragraphsBeforeOverflow - 1)));
    await afterTwoFrames();
    await expect(scroll.scrollHeight).toBe(scroll.clientHeight);
    await expect(scroll.scrollTop).toBe(0);

    await expectGlide(scroll, firstParagraph, async () => {
      canvas.getByRole('button', { name: 'Append paragraph' }).click();
      await canvas.findByText(wholeText(paragraph(paragraphsBeforeOverflow)));
    });
  },
};

// On a Conversation the voice reads the answer out while the Agent still writes it, and its words are drawn after the answer.
const voiceReadingOut: ConversationPartial[] = [
  {
    speaker: 'voice',
    id: 'reading-out',
    rowId: 'call-1:voice:reading-out',
    text: 'The answer so far',
  },
];

/*
 * The reveal releases streamed text after the stream, so the answer's last words are drawn after it finished. The
 * Feed follows them, and they glide as every line before them did.
 */
export const TheLastLinesRevealedAfterTheAnswerFinishesGlide: Story = {
  render: () => <StreamingFeed />,
  play: async ({ canvas, canvasElement }) => {
    const reader = await openAtEnd(canvas, canvasElement);
    await sendChunk(canvas, 1);
    await glided(reader, 1);

    stream.finish?.();
    await canvas.findByText(wholeText(paragraph(2)));

    await glided(reader, 2);
    await waitFor(() => expect(scrolledToEnd(reader.scroll)).toBe(true));
  },
};

export const AnAnswerTheVoiceReadsOutGlides: Story = {
  render: () => <StreamingFeed partials={voiceReadingOut} />,
  play: async ({ canvas, canvasElement }) => {
    const reader = await openAtEnd(canvas, canvasElement);
    await canvas.findByText(wholeText('The answer so far'));

    await sendChunk(canvas, 1);
    await glided(reader, 1);
  },
};

// A line that fits the bubble, then a second paragraph, so the row being said grows taller.
const saidStart = 'Can you check whether the release build passed on iOS?';

const saidMore = `${saidStart}\n\nAnd whether the web build passed before the tag.`;

const growingSpeech: { grow: (() => void) | null } = { grow: null };

// The person's words on a call, drawn at the end of the long Feed and then given another line.
function GrowingSpeech(): React.JSX.Element {
  const [text, setText] = useState(saidStart);
  useEffect(() => {
    growingSpeech.grow = (): void => setText(saidMore);

    return (): void => {
      growingSpeech.grow = null;
    };
  }, []);

  return (
    <Feed
      {...feedArgs}
      sessionId={sessionId}
      items={toFeedView(longTail, longSnapshot).items}
      partials={[
        {
          speaker: 'person',
          id: 'said-1',
          rowId: 'call:person:said-1',
          text,
        },
      ]}
    />
  );
}

// Words still being said grow the Feed's end the way an answer's lines do, and that growth glides.
export const WordsBeingSaidGlideAsTheyWrap: Story = {
  render: () => <GrowingSpeech />,
  play: async ({ canvas, canvasElement }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true), settleWait);
    await canvas.findByText(wholeText(saidStart));
    await waitFor(() => expect(growingSpeech.grow).not.toBeNull(), settleWait);
    await afterTwoFrames();
    const frame = canvasElement.querySelector('.feed-scrollbar');
    animate?.mockClear();
    const before = scroll.scrollTop;

    growingSpeech.grow?.();
    // The words arrive on the pacer's ticks, split across the spans a line fades in with.
    await canvas.findByText(
      (_content, element) =>
        element?.textContent?.includes('before the tag') === true &&
        ![...(element?.children ?? [])].some((child) =>
          child.textContent?.includes('before the tag'),
        ),
      undefined,
      settleWait,
    );
    await waitFor(
      () => expect(scroll.scrollTop).toBeGreaterThan(before),
      settleWait,
    );
    await waitFor(
      () =>
        expect(
          animate?.mock.contexts.filter((element) => element === frame)
            .length,
        ).toBeGreaterThan(0),
      settleWait,
    );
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
    const firstParagraph = await canvas.findByText(wholeText(paragraph(0)));
    await afterTwoFrames();

    await expectGlide(reader.scroll, firstParagraph, () =>
      sendChunk(canvas, 1),
    );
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
