import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { expect, spyOn, waitFor } from 'storybook/test';
import { cdp } from 'vitest/browser';
import { Markdown } from './index';

const sendId = 'send';

const streamingProse = '.streaming-prose';

const meta = {
  title: 'Tests/Design System/Primitives/Content/Markdown/Arriving',
  parameters: { screenPreview: true },
  beforeEach: async () => {
    await cdp().send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: 'no-preference' },
        { name: 'forced-colors', value: 'none' },
      ],
    });

    await waitFor(() =>
      expect(
        matchMedia(
          '(prefers-reduced-motion: no-preference) and (forced-colors: none)',
        ).matches,
      ).toBe(true),
    );

    return async (): Promise<void> => {
      await cdp().send('Emulation.setEmulatedMedia', { features: [] });
    };
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

// An answer as three chunks leave it: its first words, more of the same paragraph, then a second paragraph.
const secondParagraph = 'A second paragraph';

const answers = [
  'Hello',
  'Hello **bright** world',
  `Hello **bright** world again\n\n${secondParagraph}`,
];

function Answer({ streaming }: { streaming: boolean }): React.JSX.Element {
  const [sent, setSent] = useState(0);
  const text = answers[Math.min(sent, answers.length - 1)] ?? '';

  return (
    <Pressable testID={sendId} onPress={() => setSent((chunks) => chunks + 1)}>
      <View>
        <Markdown text={text} streaming={streaming} />
      </View>
    </Pressable>
  );
}

const masks = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(
    '.streaming-prose[style*="mask-image"]',
  ),
];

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
  play: async ({ canvas, userEvent }) => {
    const send = await canvas.findByTestId(sendId);

    await canvas.findByText('Hello');

    await userEvent.click(send);
    const paragraphs = await canvas.findAllByText(/^Paragraph \d+ arrives/);

    const effects = paragraphs.flatMap((paragraph) =>
      paragraph
        .getAnimations({ subtree: true })
        .flatMap(({ effect }) =>
          effect ? [Number(effect.getComputedTiming().endTime)] : [],
        ),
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
    await expect(masks(canvasElement)).toEqual([]);

    using animate = spyOn(Element.prototype, 'animate');

    await userEvent.click(send);
    const bright = await canvas.findByText('bright');
    const paragraph = bright.closest(streamingProse);
    await expect(
      animate.mock.contexts.filter((element) => element === paragraph),
    ).toEqual([paragraph]);
    await expect(canvas.queryAllByTestId('arriving-text')).toHaveLength(0);

    await userEvent.click(send);
    const next = await canvas.findByText(secondParagraph);
    await expect(next.closest(streamingProse)).not.toBe(paragraph);
    await expect(bright.closest(streamingProse)).toBe(paragraph);

    await waitFor(() => expect(masks(canvasElement)).toEqual([]));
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

    await expect(masks(canvasElement)).toEqual([]);
  },
};
