import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect } from 'vitest';
import { settleLayout } from '#mocks/story-layout';
import { isChartDrawingReady } from './chart-drawing-ready';
import { Wall } from './chart-wall.stories';

const meta = {
  title: 'Tests/Design System/Primitives/Visual/ChartWall',
  parameters: { screenPreview: true },
  tags: ['!dev'],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const budget = 14;

const metricName = /^Metric \d+$/;

export const EveryVisibleChartDraws: Story = {
  ...Wall,
  play: async ({ mount }) => {
    await settleLayout('wide');
    const canvas = await mount();
    const scroller = await canvas.findByLabelText('Metrics');

    const visibleCharts = (): HTMLElement[] => {
      const viewport = scroller.getBoundingClientRect();

      return canvas
        .getAllByRole('img', { name: metricName })
        .filter((chart) => {
          const { height, top, bottom } = chart.getBoundingClientRect();

          return height > 0 && bottom > viewport.top && top < viewport.bottom;
        })
        .sort(
          (left, right) =>
            left.getBoundingClientRect().top -
              right.getBoundingClientRect().top ||
            left.getBoundingClientRect().left -
              right.getBoundingClientRect().left,
        );
    };

    const drawingModes = (): string[] =>
      visibleCharts()
        .map((chart, index) => {
          if (!isChartDrawingReady(chart)) return `undrawn ${index}`;

          const drawing = chart.querySelector('canvas');
          const still = drawing?.getContext('2d');

          if (index < budget) return still ? `unexpected still ${index}` : '';

          if (!drawing || !still) return `missing still ${index}`;

          const { data } = still.getImageData(
            0,
            0,
            drawing.width,
            drawing.height,
          );

          return data.some((alpha, channel) => channel % 4 === 3 && alpha > 0)
            ? ''
            : `empty still ${index}`;
        })
        .filter(Boolean);

    await expect.poll(() => visibleCharts().length).toBeGreaterThan(budget);
    await expect.poll(drawingModes, { timeout: 10_000 }).toEqual([]);

    // Put the fourth row at the top, moving still-mounted tiles out of view.
    const fourthRow = canvas.getByRole('img', { name: 'Metric 18' });
    scroller.scrollTop +=
      fourthRow.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top;

    await expect
      .poll(() => visibleCharts()[0]?.getAttribute('aria-label'))
      .toBe('Metric 18');
    await expect.poll(drawingModes, { timeout: 10_000 }).toEqual([]);
  },
};
