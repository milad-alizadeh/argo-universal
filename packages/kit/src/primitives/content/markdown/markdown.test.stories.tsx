import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type ReactElement, useEffect, useState } from 'react';
import { expect, waitFor } from 'storybook/test';
import { Markdown } from './index';

const meta = {
  title: 'Tests/Design System/Primitives/Content/Markdown',
  component: Markdown,
  args: { text: '# Overview\n\n## Details\n\n3. Third\n4. Fourth' },
} satisfies Meta<typeof Markdown>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Headings: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Overview' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Details' }),
    ).toBeVisible();
  },
};

export const TableContent: Story = {
  args: { text: '| Name | Value |\n| --- | --- |\n| **Item** | `42` |' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('columnheader', { name: 'Name' }),
    ).toBeVisible();
    // The first cell names its whole row, since the cells sit in columns rather than rows.
    await expect(canvas.getByRole('cell', { name: /Item/ })).toBeVisible();
    await expect(canvas.getByRole('cell', { name: '42' })).toBeVisible();
  },
};

export const FenceUsesCode: Story = {
  args: { text: '```sh\necho ready\n```' },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('code-text')).toHaveTextContent(
      'echo ready',
    );
    await expect(
      canvas.getByRole('button', { name: 'Copy code' }),
    ).toBeInTheDocument();
  },
};

export const Streaming: Story = {
  args: { text: 'Text arriving', streaming: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Text arriving')).toBeVisible();
    await expect(
      canvas.queryByTestId('streaming-caret'),
    ).not.toBeInTheDocument();
  },
};

export const FormattedTableHeader: Story = {
  args: { text: '| **Name** | *Value* |\n| --- | --- |\n| Item | 42 |' },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('columnheader', { name: 'Name' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('columnheader', { name: 'Value' }),
    ).toBeVisible();
  },
};

export const OrderedListStart: Story = {
  args: { text: '3. Third\n4. Fourth' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('3.')).toBeVisible();
    await expect(canvas.getByText('4.')).toBeVisible();
  },
};

// A link's href is Agent text, not an App route: only a URL Argo follows draws as a link.
function inertLink(href: string): Story {
  return {
    args: { text: `[qa-note.txt](${href})` },
    play: async ({ canvas }) => {
      await expect(canvas.getByText('qa-note.txt')).toBeVisible();
      await expect(canvas.queryByRole('link')).not.toBeInTheDocument();
    },
  };
}

export const AppRouteLookingLinkIsInert = inertLink('/settings');

export const WebLinkKeepsItsHref: Story = {
  args: { text: '[a page](https://example.com/a%20b)' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'a page' })).toHaveAttribute(
      'href',
      'https://example.com/a%20b',
    );
  },
};

const longProse = Array.from(
  { length: 12 },
  (_, line) => `Sentence number ${line + 1} fills out the prompt.`,
).join(' ');

// Swaps in the long text after `growAfterMs`, so the first layout has already reported one line.
function GrowingClampedMarkdown({
  growAfterMs,
}: {
  growAfterMs: number;
}): ReactElement {
  const [text, setText] = useState('One line');
  useEffect(() => {
    const timer = setTimeout(() => setText(longProse), growAfterMs);

    return (): void => clearTimeout(timer);
  }, [growAfterMs]);

  return (
    <div data-testid="frame" style={{ width: 240 }}>
      <Markdown text={text} numberOfLines={4} />
    </div>
  );
}

// The content's first layout reports one line, then the real, taller height arrives. The clamp holds throughout, never drawing the long content at its natural height over the rows beside it.
export const ClampHoldsWhenContentGrowsAfterFirstLayout: Story = {
  render: () => <GrowingClampedMarkdown growAfterMs={120} />,
  play: async ({ canvas }) => {
    const frame = await canvas.findByTestId('frame');
    await canvas.findByText('One line');
    const oneLine = frame.getBoundingClientRect().height;
    let tallest = 0;

    const observer = new ResizeObserver(() => {
      tallest = Math.max(tallest, frame.getBoundingClientRect().height);
    });

    observer.observe(frame);

    try {
      await waitFor(() => expect(tallest).toBeGreaterThan(oneLine));
    } finally {
      observer.disconnect();
    }

    await expect(tallest).toBeLessThanOrEqual(oneLine * 4 + 1);
  },
};

export const IncompleteEmphasisDoesNotFlashAList: Story = {
  args: { text: 'Before.\n\n*', streaming: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Before.')).toBeVisible();
    await expect(canvas.queryByText('•')).toBeNull();
    await expect(canvas.queryByTestId('streaming-caret')).toBeNull();
  },
};
