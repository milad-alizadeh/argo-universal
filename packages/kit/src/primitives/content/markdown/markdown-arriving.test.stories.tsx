import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { cdp } from 'vitest/browser';
import { Markdown } from './index';
import { drainMilliseconds } from './paced-text';
import { fadeMilliseconds } from './reveal-timing';

async function emulateMotion(
  motion: 'no-preference' | 'reduce',
): Promise<() => Promise<void>> {
  await cdp().send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: motion },
      { name: 'forced-colors', value: 'none' },
    ],
  });

  await waitFor(() =>
    expect(matchMedia(`(prefers-reduced-motion: ${motion})`).matches).toBe(
      true,
    ),
  );

  return async (): Promise<void> => {
    await cdp().send('Emulation.setEmulatedMedia', { features: [] });
  };
}

const meta = {
  title: 'Tests/Design System/Primitives/Content/Markdown/Arriving',
  parameters: { screenPreview: true },
  beforeEach: (): Promise<() => Promise<void>> =>
    emulateMotion('no-preference'),
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const sendId = 'send';

const answerId = 'answer';

const arrivingId = 'arriving-text';

// An answer as chunks leave it: its first words, more of the same paragraph, then a second paragraph.
const secondParagraph = 'A second paragraph';

const answers = [
  'Hello',
  'Hello **bright** world',
  `Hello **bright** world again\n\n${secondParagraph}`,
];

// A long numbered list, sent as one chunk after the answer's first words. No item's text holds a number followed by a dot.
const listItems = Array.from(
  { length: 32 },
  (_, index) =>
    `${index + 1}. The item in place ${index + 1} carries a short sentence of plain words`,
);

const lastItem = listItems.at(-1)?.replace(/^\d+\. /, '') ?? '';

const longList = [
  'Here is the list:',
  `Here is the list:\n\n${listItems.join('\n')}`,
];

function Answer({
  streaming,
  chunks = answers,
}: {
  streaming: boolean;
  chunks?: string[];
}): React.JSX.Element {
  const [sent, setSent] = useState(0);
  const text = chunks[Math.min(sent, chunks.length - 1)] ?? '';

  return (
    <Pressable testID={sendId} onPress={() => setSent((count) => count + 1)}>
      <View testID={answerId}>
        <Markdown text={text} streaming={streaming} />
      </View>
    </Pressable>
  );
}

const arrivingText = (root: HTMLElement): string =>
  [...root.querySelectorAll(`[data-testid="${arrivingId}"]`)]
    .map((element) => element.textContent)
    .join('');

/*
 * The reveal trails a burst by a few drain times, however long the burst: about 2 s for the long list. A loaded CI
 * runner draws its ticks late, so this allows four times that; the line-at-a-time sweep it replaced took 50 s.
 */
const revealWithin = { timeout: drainMilliseconds * 16 };

const burstParagraphs = Array.from(
  { length: 24 },
  (_, index) =>
    `Paragraph ${index + 1} arrives while earlier paragraphs are still being revealed.`,
);

function ParagraphBurst(): React.JSX.Element {
  const [sent, setSent] = useState(false);

  return (
    <Pressable testID={sendId} onPress={() => setSent(true)}>
      <View>
        <Markdown
          text={sent ? ['Hello', ...burstParagraphs].join('\n\n') : 'Hello'}
          streaming
        />
      </View>
    </Pressable>
  );
}

export const ParagraphBurstKeepsRevealWithinTwoSeconds: Story = {
  render: () => <ParagraphBurst />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const send = await canvas.findByTestId(sendId);

    await canvas.findByText('Hello');

    await userEvent.click(send);
    await waitFor(
      () => expect(canvasElement.textContent).toContain(burstParagraphs.at(-1)),
      revealWithin,
    );

    const effects = canvasElement
      .getAnimations({ subtree: true })
      .flatMap(({ effect }) =>
        effect ? [Number(effect.getComputedTiming().endTime)] : [],
      );

    await expect(effects.length).toBeGreaterThan(0);
    await expect(Math.max(...effects)).toBeLessThanOrEqual(2000);
  },
};

export const NewTextFadesInAndReadTextDoesNot: Story = {
  render: () => <Answer streaming />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const send = await canvas.findByTestId(sendId);
    await canvas.findByText('Hello');
    await expect(arrivingText(canvasElement)).toBe('');

    await userEvent.click(send);
    const bright = await canvas.findByText('bright', {}, revealWithin);

    // The fade's class and the settle that follows it read one length (reveal-timing.web.ts).
    await expect(getComputedStyle(bright).animationDuration).toBe(
      `${fadeMilliseconds / 1000}s`,
    );
    await expect(
      bright.closest(`[data-testid="${arrivingId}"]`),
    ).not.toBeNull();
    await expect(arrivingText(canvasElement)).not.toContain('Hello');

    await userEvent.click(send);
    const answer = await canvas.findByTestId(answerId);
    await waitFor(
      () => expect(answer.textContent).toContain(secondParagraph),
      revealWithin,
    );
    await expect(arrivingText(canvasElement)).toContain('second');

    await waitFor(
      () => expect(arrivingText(canvasElement)).toBe(''),
      revealWithin,
    );
  },
};

export const SettledTextNeverFades: Story = {
  render: () => <Answer streaming={false} />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const send = await canvas.findByTestId(sendId);

    await userEvent.click(send);
    await canvas.findByText('bright');
    await userEvent.click(send);
    await canvas.findByText(secondParagraph);

    await expect(arrivingText(canvasElement)).toBe('');
  },
};

// A marker with no text after it: the next marker, or the end, follows it at once.
const bareMarker = /\d\.(?:\d|$)/;

/*
 * A long list sent in one chunk is revealed within the pacer's bound, not a line at a time behind it, and no
 * number is ever drawn before its item has words.
 */
export const LongListKeepsUpAndNoMarkerLeadsItsText: Story = {
  render: () => <Answer streaming chunks={longList} />,
  play: async ({ canvas, userEvent }) => {
    const send = await canvas.findByTestId(sendId);
    const answer = await canvas.findByTestId(answerId);
    const drawings: string[] = [];

    const observer = new MutationObserver(() =>
      drawings.push(answer.textContent),
    );

    observer.observe(answer, {
      subtree: true,
      childList: true,
      characterData: true,
    });

    await userEvent.click(send);
    await waitFor(
      () => expect(answer.textContent).toContain(lastItem),
      revealWithin,
    );
    observer.disconnect();

    await expect(
      drawings.filter((drawing) => bareMarker.test(drawing)),
    ).toEqual([]);
    await expect(drawings.length).toBeGreaterThan(2);
  },
};

export const ReducedMotionShowsTheWholeListAtOnce: Story = {
  beforeEach: (): Promise<() => Promise<void>> => emulateMotion('reduce'),
  render: () => <Answer streaming chunks={longList} />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const send = await canvas.findByTestId(sendId);

    await userEvent.click(send);
    await canvas.findByText(
      lastItem,
      { exact: false },
      { timeout: drainMilliseconds },
    );

    await expect(canvasElement.getAnimations({ subtree: true })).toEqual([]);
  },
};
