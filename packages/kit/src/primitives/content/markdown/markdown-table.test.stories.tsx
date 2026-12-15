import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { settleLayout } from '#mocks/story-layout';
import { Button } from '#primitives/actions/button';
import { canPointAt } from '../../../../mocks/point-hit';
import { Markdown } from './index';
import { longToolName } from './markdown-fixtures';

const meta = {
  title: 'Tests/Design System/Primitives/Content/Markdown/Table',
  component: Markdown,
  args: { text: '' },
} satisfies Meta<typeof Markdown>;

export default meta;

type Story = StoryObj<typeof meta>;

export const HeaderLinksStayReachable: Story = {
  args: {
    text: '| [Read more](https://example.com) | Value |\n| --- | --- |\n| Item | 42 |',
  },
  play: async ({ canvas }) => {
    const link = canvas.getByRole('link', { name: 'Read more' });
    await expect(link).toHaveAttribute('href', 'https://example.com');
    await waitFor(() => expect(canPointAt(link)).toBe(true));
  },
};

const longCell =
  'This is a long description that should wrap across several lines because it contains many ordinary words that must remain readable in the table cell.';

export const WrappedCellsRemainReadable: Story = {
  args: {
    text: `| Name | Value |\n| --- | --- |\n| First | ${longCell} [Read more](https://example.com) |\n| Second | Next row |`,
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const link = canvas.getByRole('link', { name: 'Read more' });
    await waitFor(() => expect(canPointAt(link)).toBe(true));
    await expect(canvas.getByText('Next row')).toBeVisible();
  },
};

export const CompactCellLinksAreTabbable: Story = {
  args: {
    text: '| Name | Info |\n| --- | --- |\n| [First link](https://example.com/a) | [Later link](https://example.com/b) |',
  },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    const first = canvas.getByRole('link', { name: 'First link' });
    const later = canvas.getByRole('link', { name: 'Later link' });

    first.focus();
    await expect(first).toHaveFocus();
    await userEvent.tab();
    await expect(later).toHaveFocus();
  },
};

function horizontalScroller(element: HTMLElement | null): HTMLElement {
  if (!element) throw new Error('Expected the table to scroll');

  if (getComputedStyle(element).overflowX === 'auto') return element;

  return horizontalScroller(element.parentElement);
}

export const WideTablesKeepEveryColumnReachable: Story = {
  args: {
    text: '| Component | Platform | Status | Owner | Updated | Coverage | Notes |\n| --- | --- | --- | --- | --- | --- | --- |\n| Table primitive row | iOS and Android both | Waiting on review | Design systems team | Three days ago | Partially covered | Last column |',
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const last = canvas.getByText('Last column');
    const scroller = horizontalScroller(last);
    scroller.scrollLeft = scroller.scrollWidth;
    await waitFor(() => expect(scroller.scrollLeft).toBeGreaterThan(0));
    await waitFor(() => expect(canPointAt(last)).toBe(true));
  },
};

// Inline code is drawn as its own box, so a prose cell that holds some is the case that once widened the grid.
const codeCell = `The card measured its rows before \`useWholeLineClamp\` settled, so \`ClampedBlock\` cut the last line of every row in half`;

export const ProseTablesFitTheColumn: Story = {
  args: {
    text: `| Problem | Cause | Fix |\n| --- | --- | --- |\n| Rows inside cards clipped | ${codeCell} | Keep rows whole |\n| Footer has no icon | Short | ${longCell} Final fix |`,
  },
  play: async ({ canvas }) => {
    for (const layout of ['wide', 'tablet'] as const) {
      await settleLayout(layout);
      const last = canvas.getByText(/Final fix/);
      const scroller = horizontalScroller(last);
      await waitFor(() =>
        expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth),
      );
      await waitFor(() => expect(canPointAt(last)).toBe(true));
    }
  },
};

// Whether a header's drawn text is cut short: text that overflows its own box is what an ellipsis hides.
function truncatedTexts(header: HTMLElement): HTMLElement[] {
  return [header, ...header.querySelectorAll<HTMLElement>('*')].filter(
    (element) => element.scrollWidth > element.clientWidth,
  );
}

export const ShortHeadersAreNeverCut: Story = {
  args: {
    text: '| Column A | Column B | Column C |\n| --- | --- | --- |\n| one | two | three |',
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const headers = canvas.getAllByRole('columnheader');
    await expect(headers).toHaveLength(3);
    await waitFor(() =>
      expect(headers.flatMap((header) => truncatedTexts(header))).toEqual([]),
    );
  },
};

function StreamingTable(): React.JSX.Element {
  const [value, setValue] = useState('One');
  const text = `| Name | Value |\n| --- | --- |\n| [Details](https://example.com) ${value}`;

  return (
    <>
      <Button label="Append text" onPress={() => setValue('One more')} />
      <Markdown text={text} streaming />
    </>
  );
}

export const GrowingCellKeepsItsRow: Story = {
  render: () => <StreamingTable />,
  play: async ({ canvas, userEvent }) => {
    const link = await canvas.findByRole('link', { name: 'Details' });
    await userEvent.click(canvas.getByRole('button', { name: 'Append text' }));
    await canvas.findByText(/One more/);
    await expect(canvas.getByRole('link', { name: 'Details' })).toBe(link);
  },
};

export const LongCellsStayInTheirColumn: Story = {
  args: {
    text: `| Tool | Server | Tokens |\n| --- | --- | --- |\n| ${longToolName} | claude.ai Datadog | 412 |`,
  },
  play: async ({ canvas }) => {
    for (const layout of ['wide', 'phone'] as const) {
      await settleLayout(layout);
      const name = canvas.getByText(longToolName);
      const server = canvas.getByText('claude.ai Datadog');

      await waitFor(() =>
        expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(
          server.getBoundingClientRect().left,
        ),
      );
    }
  },
};

// Guards the row's `select-none`, which once stopped a Feed table's text from being selected.
export const TableTextIsSelectable: Story = {
  args: {
    text: '| Name | Value |\n| --- | --- |\n| Size | Small |',
    selectable: true,
  },
  play: async ({ canvas }) => {
    await settleLayout('wide');
    const cell = canvas.getByText('Small');
    await expect(getComputedStyle(cell).userSelect).not.toBe('none');
  },
};

// The box the text itself fills, not the cell around it, which can be wider.
function textBox(element: HTMLElement): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(element);

  return range.getBoundingClientRect();
}

// The space between the end of a column's widest text and the start of the next column's text, for each pair.
function columnGaps(
  columns: readonly (readonly string[])[],
  canvasElement: HTMLElement,
): number[] {
  const boxes = columns.map((texts) =>
    texts.map((text) => textBox(within(canvasElement).getByText(text))),
  );

  return boxes.slice(1).map((next, index) => {
    const end = Math.max(...(boxes[index] ?? []).map((box) => box.right));
    const start = Math.min(...next.map((box) => box.left));

    return Math.round(start - end);
  });
}

export const ColumnsFitTheirContent: Story = {
  args: {
    text: '| Tool | Server | Tokens |\n| --- | --- | --- |\n| Read | claude.ai Datadog | 412 |\n| Bash | GitHub | 9 |',
  },
  play: async ({ canvasElement }) => {
    const columns = [
      ['Tool', 'Read', 'Bash'],
      ['Server', 'claude.ai Datadog', 'GitHub'],
      ['Tokens', '412', '9'],
    ];

    for (const layout of ['wide', 'phone'] as const) {
      await settleLayout(layout);
      // Each column ends where its widest text ends, so every pair of columns is the same distance apart.
      await waitFor(() => {
        const gaps = columnGaps(columns, canvasElement);

        return expect(
          Math.max(...gaps) - Math.min(...gaps),
        ).toBeLessThanOrEqual(1);
      });
    }
  },
};

export const FirstColumnScrollsWithTheRest: Story = {
  args: {
    text: '| Component | Platform | Status | Owner | Updated | Coverage | Notes |\n| --- | --- | --- | --- | --- | --- | --- |\n| Table primitive row | iOS and Android both | Waiting on review | Design systems team | Three days ago | Partially covered | Last column |',
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const first = canvas.getByText('Table primitive row');
    const scroller = horizontalScroller(canvas.getByText('Last column'));
    await expect(scroller.contains(first)).toBe(true);

    const before = first.getBoundingClientRect().left;
    scroller.scrollLeft = scroller.scrollWidth;
    await waitFor(() =>
      expect(first.getBoundingClientRect().left).toBeLessThan(before),
    );
  },
};
