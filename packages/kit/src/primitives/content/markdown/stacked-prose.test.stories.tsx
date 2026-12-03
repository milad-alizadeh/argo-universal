import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { Token } from 'marked';
import type * as React from 'react';
import { Profiler, useState } from 'react';
import { Pressable } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { reduceMotion } from '../../../../mocks/reduced-motion';
import { renderCounter } from '../../../../mocks/render-counts';
import { lexMarkdown } from '../../../lex-markdown';
import { fadeMilliseconds, maxCopies } from './arriving-text';
import { StackedProse } from './stacked-prose';
import { useArrivingMarks } from './use-arriving-marks';

// The prose iOS and Android draw, on the web: CI tests the web build only, and the copies are plain views here too.
const meta = {
  title: 'Tests/Design System/Primitives/Content/Markdown/StackedProse',
  parameters: { screenPreview: true },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const copyId = 'arriving-copy';

const words = [
  'Hello',
  ' **bright**',
  ' world',
  ' again',
  ' and',
  ' on',
  ' it',
];

const answerAfter = (chunks: number): string =>
  words.slice(0, chunks + 1).join('');

// What the answer draws: its words without the marks around them.
const drawnAfter = (chunks: number): string =>
  answerAfter(chunks).replaceAll('*', '');

const inlineTokens = (text: string): Token[] => {
  const [paragraph] = lexMarkdown(text);

  return paragraph && 'tokens' in paragraph ? (paragraph.tokens ?? []) : [];
};

const renders = renderCounter();

// One paragraph that grows by a word with each press, drawn as iOS and Android draw it.
function Answer(): React.JSX.Element {
  const [sent, setSent] = useState(0);
  const tokens = inlineTokens(answerAfter(sent));
  const arriving = useArrivingMarks(tokens, sent < words.length - 1);

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <Pressable testID="send" onPress={() => setSent((chunks) => chunks + 1)}>
        <StackedProse tokens={tokens} arriving={arriving} />
      </Pressable>
    </Profiler>
  );
}

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const copiesIn = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(`[data-testid="${copyId}"]`),
];

const fadeEndsWithin = { timeout: 3000 };

export const AChunkDrawsItsBlockOnceAndItsFadeDrawsNothing: Story = {
  render: () => <Answer />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const send = await canvas.findByTestId('send');
    // Text there when the block is first drawn has no copy.
    await expect(copiesIn(canvasElement)).toEqual([]);

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(send);
      await waitFor(() => expect(copiesIn(canvasElement)).toHaveLength(1));
      // Into the fade, which is the browser's here and the UI thread's on a phone.
      await wait(fadeMilliseconds / 2);
    });

    // The copy has the block's whole text, so its lines break where the block's do.
    await expect(copiesIn(canvasElement)[0]?.textContent).toBe(drawnAfter(1));
    // The chunk drew the block once, and no frame of the fade drew it again.
    await expect(counts.StackedProse?.updates).toHaveLength(1);
    await expect(counts.Copy).toEqual({
      mounts: 1,
      updates: [],
      changedProps: [],
    });
  },
};

export const AStreamKeepsAFewCopiesAndEndsWithNone: Story = {
  render: () => <Answer />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const send = await canvas.findByTestId('send');

    for (let chunk = 1; chunk < words.length; chunk += 1) {
      await userEvent.click(send);
    }

    await canvas.findAllByText(/it/);
    await expect(copiesIn(canvasElement)).toHaveLength(maxCopies);

    // Once the last fade ends the block is one text again.
    await waitFor(
      () => expect(copiesIn(canvasElement)).toEqual([]),
      fadeEndsWithin,
    );
    await expect(canvasElement.textContent).toBe(drawnAfter(words.length));
  },
};

export const ReducedMotionDrawsNoCopy: Story = {
  beforeEach: reduceMotion,
  render: () => <Answer />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByTestId('send'));
    await canvas.findByText('bright');

    await expect(copiesIn(canvasElement)).toEqual([]);
    await expect(canvasElement.textContent).toBe(drawnAfter(1));
  },
};
