import type { SessionInfo } from '@repo/contracts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { sessionRows } from '@repo/mocks/app';
import { expect } from 'storybook/test';
import {
  meta as sessionRowTestMeta,
  type Story,
} from '../../../../../mocks/session-row/session-row-story.test.mocks';
import {
  backgroundWorkSession,
  todosLeftSession,
} from './session-row-todos-fixtures';

// A Regular row's Todo pie, in its status dot's place, on a phone and a wide window.
const meta = {
  ...sessionRowTestMeta,
  title: 'Tests/Sessions/SessionRow/Todos',
};

export default meta;

const widths = [390, 1440];

// The row's status mark carries the Todo count, and no bar runs under the row.
function todoPie(session: SessionInfo, label: string): Story {
  return {
    args: { session },
    play: async ({ canvas }) => {
      for (const width of widths) {
        await settleLayout(width);
        await expect(canvas.getByTestId('session-status')).toHaveAccessibleName(
          label,
        );
        await expect(canvas.queryByRole('progressbar')).not.toBeInTheDocument();
      }
    },
  };
}

export const FailedTodos: Story = todoPie(
  { ...sessionRows.failed, plan: { done: 2, total: 3 } },
  'Failed, Todos: 2 of 3 complete',
);

export const LastStepInProgress: Story = todoPie(
  { ...sessionRows.running, plan: { done: 3, inProgress: 1, total: 4 } },
  'Running, Todos: 3 of 4 complete, 1 in progress',
);

export const LastStepInProgressDark: Story = {
  ...LastStepInProgress,
  globals: { mode: 'dark' },
};

// A Turn that ended while background work runs draws the pie, and the count's dot still names the work.
function backgroundWork(session: SessionInfo, runningDot: string): Story {
  return {
    args: { session },
    play: async ({ canvas }) => {
      for (const width of widths) {
        await settleLayout(width);
        await expect(canvas.getByTestId('session-status')).toHaveAccessibleName(
          'Idle, Todos: 3 of 5 complete',
        );
        await expect(canvas.getByTestId(runningDot)).toBeVisible();
      }
    },
  };
}

export const BackgroundTask: Story = backgroundWork(
  backgroundWorkSession.session,
  'shells-status',
);

export const Agent: Story = backgroundWork(
  { ...todosLeftSession.session, subagents: { running: 1, total: 1 } },
  'subagents-status',
);

// Once every Todo is done, the status dot comes back.
export const TodosDone: Story = {
  args: {
    session: { ...sessionRows.running, plan: { done: 4, total: 4 } },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('session-status')).toBeVisible();
    await expect(canvas.queryByLabelText(/Todos/)).not.toBeInTheDocument();
  },
};
