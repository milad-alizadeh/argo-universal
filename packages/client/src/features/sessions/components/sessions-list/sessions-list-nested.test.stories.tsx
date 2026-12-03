import { settleLayout } from '@repo/kit/mocks/story-layout';
import { expect, waitFor } from 'storybook/test';
import {
  meta as sessionsMeta,
  type Story,
} from '../../../../../mocks/sessions-list/sessions-list-story-context.test.mocks';
import {
  nestedSessions,
  orphanSessions,
} from './sessions-list-nested-fixtures';

const childTitle = 'Review the change';

const meta = { ...sessionsMeta, title: 'Tests/Sessions/SessionsList/Nested' };

export default meta;

export const WideDelegatedWork: Story = {
  args: nestedSessions,
  beforeEach: () => settleLayout('wide'),
  play: async ({ canvas }) => {
    const titles = [
      'Investigate the regression',
      childTitle,
      'Check the edge cases',
    ] as const;

    await Promise.all(
      titles.map(async (title) => {
        await expect(
          await canvas.findByRole('button', { name: `${title}, Idle` }),
        ).toBeVisible();
        await expect(
          canvas.queryByRole('button', { name: title }),
        ).not.toBeInTheDocument();
      }),
    );

    // The title is drawn beside the web press target.
    const leftOf = (title: string): number =>
      canvas.getByText(title).getBoundingClientRect().left;

    await expect(leftOf(titles[1])).toBeGreaterThan(leftOf(titles[0]));
    await expect(leftOf(titles[2])).toBeGreaterThan(leftOf(titles[1]));
  },
};

export const PhoneDelegatedWork: Story = {
  args: nestedSessions,
  beforeEach: () => settleLayout('phone'),
  play: async ({ canvas }) => {
    const rows = await canvas.findAllByRole('button', { name: /, Idle$/ });

    await expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Investigate the regression, Idle',
      'Review the change, Idle',
      'Check the edge cases, Idle',
    ]);
  },
};

export const FilteredParent: Story = {
  args: orphanSessions,
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText(childTitle)).toBeVisible());
    await expect(
      canvas.queryByText('Investigate the regression'),
    ).not.toBeInTheDocument();
  },
};
