import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, waitFor } from 'storybook/test';
import {
  runStatusFixture,
  RunStatusPreview,
} from '../../../../mocks/sessions/run-status.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/RunStatus',
  render: ({ data, switchable }): JSX.Element => (
    <RunStatusPreview data={data} switchable={switchable} />
  ),
} satisfies Meta<{
  data: ReturnType<typeof runStatusFixture>;
  switchable?: boolean;
}>;

export default meta;

type Story = StoryObj<typeof meta>;

const firstWeb = 'First: web and web shell';

export const DeliversEachAtomicRunAndShellUpdateOnce: Story = {
  args: { data: runStatusFixture() },
  play: async ({ args, canvas }) => {
    await expect(await canvas.findByText(firstWeb)).toBeVisible();
    await expect(
      await canvas.findByText('Second: web and web shell'),
    ).toBeVisible();
    args.data.commits.First.length = 0;
    args.data.commits.Second.length = 0;
    args.data.server.replace('docs');

    await expect(
      await canvas.findByText('First: docs and docs shell'),
    ).toBeVisible();
    await expect(
      await canvas.findByText('Second: docs and docs shell'),
    ).toBeVisible();
    await waitFor(() =>
      expect(args.data.commits).toEqual({
        First: ['docs and docs shell'],
        Second: ['docs and docs shell'],
      }),
    );
  },
};

export const RemountsWithTheLastRunAndShellStatus: Story = {
  args: { data: runStatusFixture(), switchable: true },
  play: async ({ args, canvas, userEvent }) => {
    await expect(await canvas.findByText(firstWeb)).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show Session B' }),
    );
    await expect(
      await canvas.findByText('First: worker and worker shell'),
    ).toBeVisible();
    args.data.server.hold();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show Session A' }),
    );

    await waitFor(() => expect(args.data.server.subscriptions()).toBe(1));
    await expect(await canvas.findByText(firstWeb)).toBeVisible();

    args.data.server.replace('docs');
    await expect(
      await canvas.findByText('First: docs and docs shell'),
    ).toBeVisible();
  },
};
