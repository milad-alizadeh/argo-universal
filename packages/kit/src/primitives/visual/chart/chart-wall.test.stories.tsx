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

export const FirstVisibleChartsDrawAfterScroll: Story = {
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

    const slotOrderMatches = (): boolean => {
      const charts = visibleCharts();

      return (
        charts.length > budget &&
        charts.every(
          (chart, index) => isChartDrawingReady(chart) === index < budget,
        )
      );
    };

    await expect.poll(slotOrderMatches, { timeout: 10_000 }).toBe(true);

    // Put the fourth row at the top, moving still-mounted tiles out of view.
    const fourthRow = canvas.getByRole('img', { name: 'Metric 18' });
    scroller.scrollTop +=
      fourthRow.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top;

    await expect
      .poll(() => visibleCharts()[0]?.getAttribute('aria-label'))
      .toBe('Metric 18');
    await expect.poll(slotOrderMatches, { timeout: 10_000 }).toBe(true);
  },
};
