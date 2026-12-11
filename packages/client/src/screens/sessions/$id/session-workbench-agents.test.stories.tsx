import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import {
  subagentStates,
  runningSubagent,
} from '../../../features/sessions/components/subagent-list/subagent-list.mocks';
import { runningWorkflow } from '../../../features/sessions/components/subagent-list/workflow-list.mocks';
import type { SessionDetailViewProps } from './session-detail-view';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import {
  subagentsSession,
  workflowSession,
} from './session-detail-view-subagents.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/WorkbenchAgents',
  parameters: { screenPreview: true },
  args: { view: subagentsSession },
  render: ({ view }): JSX.Element => <FramedSessionPreview {...view} />,
  beforeEach: (): Promise<void> => settleLayout(1920),
} satisfies Meta<{ view: SessionDetailViewProps }>;

export default meta;

type Story = StoryObj<typeof meta>;

const cardId = 'workbench-subagents';

const activeTitle = runningSubagent.title;

const [completedAgent] = subagentStates.allFinished;

if (!completedAgent) throw new Error('Agents fixture needs a completed Agent');

const completedTitle = completedAgent.title;

export const RunningAgentsGetRowsAndTheRestCountAsDone: Story = {
  play: async ({ canvas, userEvent }) => {
    const content = within(await canvas.findByTestId(cardId));

    await waitFor(() => expect(content.getByText(activeTitle)).toBeVisible());
    await expect(content.getByLabelText('Running')).toBeVisible();
    await expect(content.getByLabelText('Needs input')).toBeVisible();
    await expect(content.queryByText(completedTitle)).toBeNull();
    await expect(
      content.getAllByRole('button', { name: /^Open / }),
    ).toHaveLength(2);
    await userEvent.click(
      await content.findByRole('button', { name: 'Show 2 done' }),
    );
    await waitFor(() =>
      expect(canvas.getByRole('tab', { name: 'Agents: 4' })).toBeVisible(),
    );
  },
};

export const DisclosureKeepsInspectorClosed: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Collapse Agents' }),
    );
    await waitFor(() => expect(canvas.queryByText(activeTitle)).toBeNull());
    await expect(
      canvas.getByRole('button', { name: 'Show Inspector' }),
    ).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Expand Agents' }),
    );
    await expect(canvas.getByText(activeTitle)).toBeVisible();
  },
};

export const FinishedAgentsAreOneDoneRow: Story = {
  args: {
    view: {
      ...subagentsSession,
      subagents: {
        ...subagentsSession.subagents,
        subagents: subagentStates.allFinished,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const content = within(await canvas.findByTestId(cardId));

    await expect(content.queryByLabelText('Running')).toBeNull();
    await expect(content.queryByRole('button', { name: /^Open / })).toBeNull();
    await userEvent.click(
      await content.findByRole('button', { name: 'Show 2 done' }),
    );
    await waitFor(() =>
      expect(canvas.getByRole('tab', { name: 'Agents: 2' })).toBeVisible(),
    );
  },
};

// A Claude workflow starts no Subagents, so the card draws it and counts the finished one.
export const RunningWorkflowGetsARowWithoutSubagents: Story = {
  args: { view: workflowSession },
  play: async ({ canvas, userEvent }) => {
    const content = within(await canvas.findByTestId(cardId));

    const row = await content.findByRole('button', {
      name: `Open ${runningWorkflow.name}`,
    });

    await expect(
      content.getByRole('button', { name: 'Show 1 done' }),
    ).toBeVisible();
    await userEvent.click(row);
    await waitFor(() =>
      expect(canvas.getByRole('tab', { name: /^Agents: / })).toBeVisible(),
    );
  },
};
