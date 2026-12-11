import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { expect, fn, waitFor } from 'storybook/test';
import { workbenchRuns } from '../../../../mocks/run-configurations';
import type { OpenSessionViewProps } from './session-detail-view';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/WorkbenchRuns',
  parameters: { screenPreview: true },
  render: ({ runs }): ReactElement => (
    <FramedSessionPreview state="open" {...idleSession} runs={runs} />
  ),
  beforeEach: (): Promise<void> => settleLayout(2560),
  args: {
    runs: {
      runs: workbenchRuns,
      onStart: fn(),
      onStop: fn(),
      onRestart: fn(),
      renderTerminal: (): null => null,
    },
  },
} satisfies Meta<Pick<OpenSessionViewProps, 'runs'>>;

export default meta;

type Story = StoryObj<typeof meta>;

const webTerminalRow = { name: /^Open web Terminal,/ };

export const OpensSiblingTerminalsAndClosesWithoutStopping: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', webTerminalRow));
    await waitFor(() =>
      expect(canvas.getByRole('tabpanel', { name: 'web' })).toBeVisible(),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: /^Open docs Terminal,/ }),
    );
    await expect(canvas.getByRole('tab', { name: 'web' })).toBeVisible();
    await expect(canvas.getByRole('tab', { name: 'docs' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Close docs' }));

    await waitFor(() =>
      expect(canvas.queryByRole('tab', { name: 'docs' })).toBeNull(),
    );
    await waitFor(() =>
      expect(canvas.getByRole('tabpanel', { name: 'web' })).toBeVisible(),
    );
    await expect(args.runs?.onStop).not.toHaveBeenCalled();
  },
};

export const HighlightsTheSelectedRun: Story = {
  play: async ({ canvas, userEvent }) => {
    const selectionAttribute = 'aria-pressed';
    const web = await canvas.findByRole('button', webTerminalRow);
    const docs = canvas.getByRole('button', { name: /^Open docs Terminal,/ });

    await userEvent.click(web);
    await expect(web).toHaveAttribute(selectionAttribute, 'true');

    await userEvent.click(docs);
    await expect(docs).toHaveAttribute(selectionAttribute, 'true');
    await expect(web).toHaveAttribute(selectionAttribute, 'false');
  },
};
