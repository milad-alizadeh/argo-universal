import { renderCounter } from '@repo/kit/mocks/render-counts';
import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { MarkdownClampLineHeight } from '@repo/kit/primitives/content/markdown';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Profiler, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { expect, waitFor, within } from 'storybook/test';
import { lineViews } from '../../../../../mocks/line-views';
import {
  type MockAgent,
  recordedImageUrl,
  recordedPrompt,
  recordedUserMessage,
} from '../../../../lib/product/feed-message.mocks';
import { UserMessage } from './user-message';
import { spokenPrompt } from './user-message-fixtures';

const meta = {
  title: 'Tests/Feed/UserMessage',
  globals: { mode: 'light' },
  component: UserMessage,
  // The Feed gives every row its full width.
  decorators: [
    (Story): React.JSX.Element => (
      <View className="w-full">
        <Story />
      </View>
    ),
  ],
  args: {
    row: recordedUserMessage('agent-1', 'interrupt'),
    imageUrl: recordedImageUrl,
  },
} satisfies Meta<typeof UserMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

const widths = [layoutWidths.phone, layoutWidths.wide];

function first(elements: HTMLElement[], missing: string): HTMLElement {
  const [element] = elements;

  if (!element) throw new Error(missing);

  return element;
}

export const InlineCode: Story = {
  play: async ({ canvas }) => {
    for (const width of widths) {
      await settleLayout(width);

      const codeElement = first(
        canvas.getAllByText('sleep 20 && echo done', { exact: true }),
        'Inline code is missing',
      );

      const prose = first(
        canvas.getAllByText(/^Run the shell command/),
        'Message prose is missing',
      );

      await expect(codeElement).toBeVisible();
      await expect(prose).toBeVisible();
      await waitFor(() =>
        expect(canvas.queryByRole('button', { name: 'Show more' })).toBeNull(),
      );
      const container = prose.closest('.w-full');

      if (!container) throw new Error('Expected the Feed row');
      await expect(prose.getBoundingClientRect().right).toBeLessThanOrEqual(
        container.getBoundingClientRect().right,
      );
    }
  },
};

const imageRecording = 'image-prompt';

function opensImage(agent: MockAgent, width: number): Story {
  return {
    args: { row: recordedUserMessage(agent, imageRecording) },
    play: async ({ canvas, userEvent }) => {
      await settleLayout(width);
      await expect(within(document.body).queryByRole('dialog')).toBeNull();

      const thumbnail = canvas.getByRole('button', {
        name: 'Open image, 32×32',
      });

      await waitFor(() => expect(thumbnail).toBeEnabled());
      const thumbnailWidth = thumbnail.getBoundingClientRect().width;
      await userEvent.click(thumbnail);
      const dialog = await within(document.body).findByRole('dialog');
      const image = within(dialog).getByRole('img', { name: '32×32' });
      await waitFor(() => expect(dialog).toBeVisible());
      await expect(image.getBoundingClientRect().width).toBeGreaterThan(
        thumbnailWidth,
      );
      await userEvent.keyboard('{Escape}');
      await waitFor(() =>
        expect(within(document.body).queryByRole('dialog')).toBeNull(),
      );
    },
  };
}

export const FirstAgentOpensImagePhone = opensImage(
  'agent-1',
  layoutWidths.phone,
);

export const FirstAgentOpensImageWide = opensImage(
  'agent-1',
  layoutWidths.wide,
);

export const SecondAgentOpensImagePhone = opensImage(
  'agent-2',
  layoutWidths.phone,
);

export const SecondAgentOpensImageWide = opensImage(
  'agent-2',
  layoutWidths.wide,
);

// A sent image keeps the name it was attached under, on its button and in its viewer.
const namedImage = 'qa-red.png';

const recordedImagePrompt = recordedUserMessage('agent-1', imageRecording);

export const NamedImageOpensWithItsName: Story = {
  args: {
    row: {
      ...recordedImagePrompt,
      content: recordedImagePrompt.content.map((block) =>
        block.type === 'image' ? { ...block, name: namedImage } : block,
      ),
    },
  },
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);

    const thumbnail = canvas.getByRole('button', {
      name: `Open image, ${namedImage}`,
    });

    await waitFor(() => expect(thumbnail).toBeEnabled());
    await settleOverlays(thumbnail);
    await userEvent.click(thumbnail);

    const dialog = await within(document.body).findByRole('dialog', {
      name: namedImage,
    });

    await waitFor(() => expect(dialog).toBeVisible());

    await expect(
      within(dialog).getByRole('img', { name: namedImage }),
    ).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  },
};

const markdownRecording = 'markdown-prompt';

// A prompt that is only a list sizes its bubble to the items' text, rather than to the markers, so a short item keeps to one line, whether or not the clamp shows it.
const listStart = '1. Read';

const listEnd = '\n\n> ';

const shortItem = 'Run the tests';

const recordedText = (agent: MockAgent): string =>
  recordedPrompt(agent, markdownRecording)
    .content.flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');

// The recorded prompt's list, from its first item up to the quote after it.
function recordedList(agent: MockAgent): string {
  const text = recordedText(agent);
  const start = text.indexOf(listStart);

  return text.slice(start, text.indexOf(listEnd, start));
}

for (const agent of ['agent-1', 'agent-2'] as const)
  if (
    !recordedList(agent).startsWith(listStart) ||
    !recordedList(agent).includes(shortItem)
  )
    throw new Error(
      `Recorded catalog needs a list from ${listStart} holding ${shortItem} in the markdown prompt`,
    );

function listOnlyPrompt(agent: MockAgent, width: number): Story {
  const row = recordedPrompt(agent, markdownRecording);

  return {
    args: {
      row: { ...row, content: [{ type: 'text', text: recordedList(agent) }] },
    },
    play: async ({ canvas }) => {
      await settleLayout(width);
      const item = canvas.getByText(shortItem, { exact: true });

      await waitFor(() => expect(lineViews(item)).toHaveLength(1));
    },
  };
}

export const FirstAgentListOnlyPromptPhone = listOnlyPrompt(
  'agent-1',
  layoutWidths.phone,
);

export const FirstAgentListOnlyPromptWide = listOnlyPrompt(
  'agent-1',
  layoutWidths.wide,
);

export const SecondAgentListOnlyPromptPhone = listOnlyPrompt(
  'agent-2',
  layoutWidths.phone,
);

export const SecondAgentListOnlyPromptWide = listOnlyPrompt(
  'agent-2',
  layoutWidths.wide,
);

// Capture the row before its inner Markdown reports layout, as a list recycling the prompt would.
function FirstLayout(
  props: React.ComponentProps<typeof UserMessage>,
): React.JSX.Element {
  const row = useRef<React.ComponentRef<typeof View>>(null);
  const [initial, setInitial] = useState(0);
  useLayoutEffect(() => {
    if (row.current) setInitial(row.current.getBoundingClientRect().height);
  }, []);

  return (
    <View style={{ width: 320 }}>
      <View ref={row} testID="measured-prompt">
        <UserMessage {...props} />
      </View>
      <Text testID="initial-height">{initial}</Text>
    </View>
  );
}

export const FirstLayoutOfCollapsedPrompt: Story = {
  args: { row: recordedPrompt('agent-1', markdownRecording) },
  render: (props) => <FirstLayout {...props} />,
  play: async ({ canvas }) => {
    const more = await canvas.findByRole('button', { name: 'Show more' });
    const initial = Number(canvas.getByTestId('initial-height').textContent);
    const row = canvas.getByTestId('measured-prompt');
    await expect(initial).toBeGreaterThan(0);
    await expect(initial).toBeLessThanOrEqual(
      row.getBoundingClientRect().height + 1,
    );
    await expect(more).toBeVisible();
  },
};

// A long markdown prompt shows only whole lines above Show more, then every line once expanded.
function showsMore(agent: MockAgent, width: number): Story {
  return {
    args: { row: recordedPrompt(agent, markdownRecording) },
    play: async ({ canvas, canvasElement, userEvent }) => {
      await settleLayout(width);
      const showMore = await canvas.findByRole('button', { name: 'Show more' });
      await waitFor(() =>
        expect(lineViews(canvasElement)).not.toContain('cut'),
      );
      await expect(lineViews(canvasElement)).toContain('hidden');
      await userEvent.click(showMore);
      await expect(
        canvas.queryByRole('button', { name: 'Show more' }),
      ).toBeNull();
      await waitFor(() =>
        expect(new Set(lineViews(canvasElement))).toEqual(new Set(['shown'])),
      );
    },
  };
}

// Between phone and wide, the prompt's fourth line ends inside a list rather than at a paragraph end.
const narrowWidth = 600;

export const FirstAgentShowMorePhone = showsMore('agent-1', layoutWidths.phone);

export const FirstAgentShowMoreNarrow = showsMore('agent-1', narrowWidth);

export const FirstAgentShowMoreWide = showsMore('agent-1', layoutWidths.wide);

export const SecondAgentShowMorePhone = showsMore(
  'agent-2',
  layoutWidths.phone,
);

export const SecondAgentShowMoreNarrow = showsMore('agent-2', narrowWidth);

export const SecondAgentShowMoreWide = showsMore('agent-2', layoutWidths.wide);

// What the person said on a Conversation is never clamped: every line shows, with no Show more.
function conversationUnclamped(width: number): Story {
  return {
    args: spokenPrompt,
    play: async ({ canvas, canvasElement }) => {
      await settleLayout(width);
      await waitFor(() =>
        expect(new Set(lineViews(canvasElement))).toEqual(new Set(['shown'])),
      );
      await expect(
        canvas.queryByRole('button', { name: 'Show more' }),
      ).toBeNull();
    },
  };
}

export const ConversationTranscriptUnclampedPhone = conversationUnclamped(
  layoutWidths.phone,
);

export const ConversationTranscriptUnclampedWide = conversationUnclamped(
  layoutWidths.wide,
);

/*
 * The same prompt fits on a wide screen, then clamps again to whole lines once the window narrows. The prompt is
 * one that clears four lines at the desktop type scale with room to spare, so the story measures the re-clamp
 * rather than where a particular sentence happens to break.
 */
export const ClampsAgainWhenNarrowed: Story = {
  args: { row: recordedUserMessage('agent-2', 'edit-states') },
  play: async ({ canvas, canvasElement }) => {
    await settleLayout('wide');
    await waitFor(() =>
      expect(canvas.queryByRole('button', { name: 'Show more' })).toBeNull(),
    );
    await settleLayout('phone');
    await canvas.findByRole('button', { name: 'Show more' });
    await waitFor(() => expect(lineViews(canvasElement)).not.toContain('cut'));
    await expect(lineViews(canvasElement)).toContain('hidden');
  },
};

// A path with no break in it wraps inside the bubble, rather than running out past its edge.
const unbrokenPath = `/Users/milad/.argo/worktrees/${'30ec09b7fb1d3cc67de7ecf425cac9c98110099090ef102872a1f449347e509b'}/${'5df0bd25-4be8-41ce-911b-90f3e8e52ab0'}`;

function unbrokenPathPrompt(width: number): Story {
  return {
    args: {
      row: {
        ...recordedUserMessage('agent-1', 'interrupt'),
        content: [{ type: 'text', text: `Read ${unbrokenPath}` }],
      },
    },
    play: async ({ canvas }) => {
      await settleLayout(width);

      const prose = canvas.getByText(new RegExp(unbrokenPath.slice(0, 20)));
      const container = prose.closest('.w-full');

      if (!container) throw new Error('Expected the Feed row');
      const bounds = container.getBoundingClientRect();
      const text = prose.getBoundingClientRect();
      await expect(text.left).toBeGreaterThanOrEqual(bounds.left);
      await expect(text.right).toBeLessThanOrEqual(bounds.right);
    },
  };
}

export const UnbrokenPathStaysInBubblePhone = unbrokenPathPrompt(
  layoutWidths.phone,
);

export const UnbrokenPathStaysInBubbleWide = unbrokenPathPrompt(
  layoutWidths.wide,
);

// Every height the row is painted at, read once a frame from the frame after it mounts, and how many frames were read.
function PaintedHeights(
  props: React.ComponentProps<typeof UserMessage>,
): React.JSX.Element {
  const row = useRef<React.ComponentRef<typeof View>>(null);
  const [heights, setHeights] = useState<number[]>([]);
  const [frames, setFrames] = useState(0);
  useLayoutEffect(() => {
    let frame = requestAnimationFrame(function read() {
      const height = row.current?.getBoundingClientRect().height ?? 0;

      setHeights((painted) =>
        painted.includes(height) ? painted : [...painted, height],
      );
      setFrames((read) => read + 1);
      frame = requestAnimationFrame(read);
    });

    return (): void => cancelAnimationFrame(frame);
  }, []);

  return (
    <View style={{ width: 320 }}>
      <View ref={row}>
        <UserMessage {...props} />
      </View>
      <Text testID="painted-heights">{heights.join(' ')}</Text>
      <Text testID="painted-frames">{frames}</Text>
    </View>
  );
}

// More frames than a late cut and its Show more take to land.
const settledFrames = 20;

// A list places the next rows against a row's first size, so a clamped prompt is painted once, with its cut and its Show more, and never at another height.
export const ClampedPromptKeepsItsFirstPaintedHeight: Story = {
  args: { row: recordedPrompt('agent-1', markdownRecording) },
  render: (props) => <PaintedHeights {...props} />,
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Show more' });
    // A busy Mac paints fewer than twenty frames in the default second.
    await waitFor(
      () =>
        expect(
          Number(canvas.getByTestId('painted-frames').textContent),
        ).toBeGreaterThanOrEqual(settledFrames),
      { timeout: 10_000 },
    );

    const painted = canvas.getByTestId('painted-heights').textContent;

    await expect(painted.split(' ')).toHaveLength(1);
    await expect(Number(painted)).toBeGreaterThan(0);
  },
};

const renders = renderCounter();

const idleLabel = 'Prompt not drawn';

let drawPrompt = (): void => {};

// Starts without the prompt, so counting covers its first draw, under the line height a Feed reads once for its rows.
function CountedPrompt(
  props: React.ComponentProps<typeof UserMessage>,
): React.JSX.Element {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    drawPrompt = (): void => setDrawn(true);
  }, []);

  return (
    <View style={{ width: 320 }}>
      <Text>{idleLabel}</Text>
      <Profiler id={renders.id} onRender={renders.onRender}>
        <MarkdownClampLineHeight>
          {drawn ? <UserMessage {...props} /> : null}
        </MarkdownClampLineHeight>
      </Profiler>
    </View>
  );
}

// A Feed draws a prompt again each time its row scrolls in, so the clamp draws once and again only with its cut, and resolves no class of its own.
export const ClampedPromptInAFeedDrawsItsClampThenItsCut: Story = {
  args: { row: recordedPrompt('agent-1', markdownRecording) },
  render: (props) => <CountedPrompt {...props} />,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText(idleLabel);

    const counts = await renders.during(canvasElement, async () => {
      drawPrompt();
      await canvas.findByRole('button', { name: 'Show more' });
    });

    await expect(counts.StyledLineClamp).toBeUndefined();
    await expect(counts.MeasuredLineClamp?.mounts).toBe(1);
    await expect(counts.MeasuredLineClamp?.updates).toHaveLength(1);
  },
};
