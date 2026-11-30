import { eachLayout, settleLayout } from '@repo/kit/mocks/story-layout';
import { isChartDrawingReady } from '@repo/kit/primitives/visual';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState } from 'react';
import type * as React from 'react';
import { Button } from 'react-native';
import { expect, waitFor, within } from 'storybook/test';
import { AgentMessage } from './agent-message';
import {
  chartAnswer,
  invalidChart,
  pairedCharts,
  streamingChart,
} from './agent-message-fixtures';

const meta = {
  title: 'Tests/Feed/AgentMessage/Chart',
  component: AgentMessage,
  args: chartAnswer,
} satisfies Meta<typeof AgentMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

const chartLabel = 'Weekly deliveries';

function StreamingChart(): React.JSX.Element {
  const [closed, setClosed] = useState(false);

  return (
    <>
      <AgentMessage {...(closed ? chartAnswer : streamingChart)} streaming />
      <Button title="Close fence" onPress={() => setClosed(true)} />
    </>
  );
}

export const DrawsWhenFenceCloses: Story = {
  render: () => <StreamingChart />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    await expect(canvas.getByTestId('code-text')).toHaveTextContent(chartLabel);
    await expect(canvas.queryByRole('img', { name: chartLabel })).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: 'Close fence' }));
    await expect(
      await canvas.findByRole('img', { name: chartLabel }),
    ).toBeVisible();

    const table = within(
      await canvas.findByRole('table', { name: `${chartLabel} data` }),
    );

    await expect(
      table.getByRole('columnheader', { name: 'Delivered' }),
    ).toBeInTheDocument();
    await expect(table.getByRole('cell', { name: '26' })).toBeInTheDocument();
    await expect(canvas.queryByTestId('code-text')).toBeNull();
  },
};

export const DrawsWithoutPreview: Story = {
  play: async ({ canvas }) => {
    await settleLayout('phone');

    const image = await canvas.findByRole('img', { name: chartLabel });

    // This x-axis label appears only after the plot lays out, outside the data table.
    const axisLabel = await within(image).findByText(
      '3',
      {},
      { timeout: 10_000 },
    );

    await expect(axisLabel).toBeVisible();
  },
};

export const InvalidChartShowsSource: Story = {
  args: invalidChart,
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('code-text')).toHaveTextContent(
      '"kind":"histogram"',
    );
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};

const feedChartCount = 18;

const feedChartKeys = Array.from(
  { length: feedChartCount },
  (_, index) => `chart-${index}`,
);

export const DrawsPastWebGLLimit: Story = {
  render: (args) => (
    <>
      {feedChartKeys.map((key) => (
        <AgentMessage key={key} {...args} />
      ))}
    </>
  ),
  play: async ({ mount }) => {
    // Fit every message in the preview so they all need a drawing at once.
    await settleLayout('phone', 4800);
    const canvas = await mount();

    await waitFor(
      async () => {
        const charts = canvas.getAllByRole('img', { name: chartLabel });

        await expect(charts).toHaveLength(feedChartCount);
        await expect(charts.every(isChartDrawingReady)).toBe(true);
      },
      { timeout: 15_000 },
    );
  },
};

// A titled Chart reads its label then its subtitle.
const pairedLabels = [
  'PRs opened and merged, Per week, last 6 weeks',
  'CI runs by result, Per week, last 6 weeks',
];

// Back-to-back Charts sit side by side on a wide Feed and one above the other on a phone.
export const PairedChartsShareARow: Story = {
  args: pairedCharts,
  play: async ({ canvas }) => {
    await eachLayout(async (wide) => {
      const [first, second] = await Promise.all(
        pairedLabels.map((name) => canvas.findByRole('img', { name })),
      );

      const left = first?.getBoundingClientRect();
      const right = second?.getBoundingClientRect();

      if (!left || !right) throw new Error('Both Charts must draw');

      if (wide) {
        await expect(right.left).toBeGreaterThanOrEqual(left.right);
        await expect(right.top).toBeLessThan(left.bottom);
      } else {
        await expect(right.top).toBeGreaterThanOrEqual(left.bottom);
      }
    });
  },
};
