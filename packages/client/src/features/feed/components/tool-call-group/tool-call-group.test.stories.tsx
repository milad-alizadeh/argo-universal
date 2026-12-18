import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor, within } from 'storybook/test';
import type { FeedGroup } from '../../view/feed-view';
import { FeedItem } from '../feed-item';
import { scriptedToolCall } from '../tool-call-description.mocks';
import {
  failedCommand,
  toolCallGroupMock,
  toolCallGroupMocks,
} from '../tool-call.mocks';
import { ToolCallGroup } from './tool-call-group';
import {
  failedCommandsGroup,
  allowedOnceHeaderGroup,
  oneCommandGroup,
} from './tool-call-group-fixtures';
import {
  commandAndFileSummary,
  commandLine,
  readFileTitle,
  runningGroupTitle,
} from './tool-call-group-play.mocks';
import { renderRecordedActivity } from './tool-call-group-preview.mocks';

const meta = {
  title: 'Tests/Feed/ToolCallGroup',
  component: ToolCallGroup,
  args: {
    group: toolCallGroupMock.group,
    renderActivity: renderRecordedActivity,
    now: toolCallGroupMock.now,
  },
} satisfies Meta<typeof ToolCallGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

const expandedAttribute = 'aria-expanded';

export const Settled: Story = {
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    const group = canvas.getByRole('button', {
      name: commandAndFileSummary,
    });

    await expect(group).toBeVisible();
    await expect(within(group).queryByText('0.3s')).not.toBeInTheDocument();
    await expect(
      canvas.queryAllByRole('button', { name: /^Read / }),
    ).toHaveLength(0);
    await userEvent.click(group);
    await expect(
      canvas.getByRole('button', { name: readFileTitle }),
    ).toBeVisible();
    await expect(
      canvas.getAllByRole('button', { name: commandLine }),
    ).toHaveLength(1);
    await userEvent.click(group);
    await waitFor(() =>
      expect(canvas.queryAllByRole('button', { name: /^Read / })).toHaveLength(
        0,
      ),
    );
  },
};

// The open group's rows stack in Feed order below its header, each clear of the next, however tight their spacing.
export const OpenRowsStack: Story = {
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    const header = canvas.getByRole('button', { name: commandAndFileSummary });

    await userEvent.click(header);

    const read = canvas.getByRole('button', { name: readFileTitle });
    const command = canvas.getByRole('button', { name: commandLine });

    await waitFor(() => expect(command).toBeVisible());

    const top = header.getBoundingClientRect();
    const rows = [read, command].map((row) => row.getBoundingClientRect());
    let above = top;

    for (const row of rows) {
      await expect(row.top).toBeGreaterThanOrEqual(above.bottom);
      await expect(row.left).toBeGreaterThanOrEqual(top.left);
      await expect(row.right).toBeLessThanOrEqual(window.innerWidth);
      above = row;
    }
  },
};

export const Running: Story = {
  args: { group: toolCallGroupMock.running },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    // The newest running call titles the group even behind a read, as Codex titles its active cell.
    const group = canvas.getByRole('button', { name: runningGroupTitle });

    await expect(group).toBeVisible();
    await expect(canvas.queryByRole('progressbar')).not.toBeInTheDocument();
    await expect(group).toHaveTextContent(`${runningGroupTitle} 23s`);
    await expect(canvas.queryByText(commandAndFileSummary)).toBeNull();
    await expect(
      canvas.queryAllByRole('button', { name: /^Read / }),
    ).toHaveLength(0);
    await userEvent.click(group);
    await expect(
      canvas.getByRole('button', { name: readFileTitle }),
    ).toBeVisible();

    // Behind the read, the running command is a row of its own, folded until pressed.
    const command = canvas.getByRole('button', { name: commandLine });

    await expect(command).toBeVisible();
    await expect(command).toHaveAttribute(expandedAttribute, 'false');
    await expect(
      canvas
        .getByRole('button', { name: readFileTitle })
        .compareDocumentPosition(command) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await userEvent.click(command);
    await expect(command).toHaveAttribute(expandedAttribute, 'true');
    await expect(canvas.getByRole('group', { name: 'Shell' })).toBeVisible();
    await userEvent.click(group);
    await waitFor(() =>
      expect(canvas.queryAllByRole('button', { name: /^Read / })).toHaveLength(
        0,
      ),
    );
  },
};

export const OpenCompletedHistory: Story = {
  args: { group: { ...toolCallGroupMock.group, state: 'open' } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', {
        name: commandAndFileSummary,
      }),
    );
    await expect(
      canvas.getAllByRole('button', {
        name: commandLine,
      }),
    ).toHaveLength(1);
  },
};

export const AgentParity: Story = {
  render: (args) => (
    <>
      {toolCallGroupMocks.map(({ agent, group }) => (
        <ToolCallGroup {...args} key={agent} group={group} />
      ))}
    </>
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    // Agent 1 reports a read Tool call. Agent 2 runs cat and classifies that Shell call as a read.
    const groups = canvas.getAllByRole('button', {
      name: commandAndFileSummary,
    });

    await expect(
      canvas.queryAllByRole('button', { name: /^Read / }),
    ).toHaveLength(0);
    await expect(canvas.queryByRole('group', { name: 'Shell' })).toBeNull();

    for (const group of groups) await userEvent.click(group);
    await expect(
      canvas.getByRole('button', { name: readFileTitle }),
    ).toBeVisible();

    const readCommand = canvas.getByRole('button', {
      name: 'Read /repo/app.txt',
    });

    // The read that ran as a command is a row of the group, folded until pressed.
    await expect(readCommand).toHaveAttribute(expandedAttribute, 'false');
    await expect(canvas.queryByText('Explored')).not.toBeInTheDocument();

    for (const group of groups) await userEvent.click(group);
    await waitFor(() =>
      expect(canvas.queryAllByRole('button', { name: /^Read / })).toHaveLength(
        0,
      ),
    );
  },
};

const editDescription = 'Updating the greeting';

function activeEditGroup(
  withHeader: boolean,
  toolCallId = 'edit-title',
): FeedGroup {
  const row = scriptedToolCall(toolCallId);

  const group: FeedGroup = {
    type: 'group',
    id: row.id,
    title: 'Working',
    state: 'open',
    items: [{ type: 'tool_call', row }],
    live: { toolCall: row, awaitingApproval: false },
  };

  if (withHeader)
    group.liveHeader = {
      text: 'Working',
      startedAt: null,
      source: { type: 'working' },
    };

  return group;
}

// A running edit keeps its Agent description above the file disclosure in a live-header group.
export const RunningEditWithLiveHeader: Story = {
  render: () => <FeedItem item={activeEditGroup(true)} imageUrl={() => ''} />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await userEvent.click(canvas.getByRole('button', { name: /Working/ }));
    await expect(canvas.getByText(editDescription)).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: /Edited hello.txt/ }),
    ).toBeVisible();
  },
};

// Without a Live header the group names the edit once, while its file remains available below.
export const RunningEditWithoutLiveHeader: Story = {
  render: () => <FeedItem item={activeEditGroup(false)} imageUrl={() => ''} />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await userEvent.click(
      canvas.getByRole('button', { name: /Updating the greeting/ }),
    );
    await expect(
      canvas.getAllByText(editDescription, {
        exact: false,
      }),
    ).toHaveLength(1);
    await expect(
      canvas.getByRole('button', { name: /Edited hello.txt/ }),
    ).toBeVisible();
  },
};

export const RunningEditWithoutDescription: Story = {
  render: () => (
    <FeedItem
      item={activeEditGroup(true, 'edit-empty-title')}
      imageUrl={() => ''}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await userEvent.click(canvas.getByRole('button', { name: /Working/ }));
    await expect(canvas.getByText('Editing file')).toBeVisible();
  },
};

// A descriptive ACP edit title remains visible alongside its diff.
export const RunningEditWithAgentDescription: Story = {
  render: () => (
    <FeedItem
      item={activeEditGroup(true, 'edit-described')}
      imageUrl={() => ''}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await userEvent.click(canvas.getByRole('button', { name: /Working/ }));
    await expect(canvas.getByText('Correcting the greeting')).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: /Edited hello.txt/ }),
    ).toBeVisible();
  },
};

// A live command's group disclosure opens its output without repeating its description.
export const RunningCommandShowsOutput: Story = {
  render: () => {
    const row = scriptedToolCall('described-running');

    const group: FeedGroup = {
      type: 'group',
      id: row.id,
      title: 'Working',
      state: 'open',
      items: [{ type: 'tool_call', row }],
      live: { toolCall: row, awaitingApproval: false },
    };

    return <FeedItem item={group} imageUrl={() => ''} />;
  },
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await userEvent.click(
      canvas.getByRole('button', { name: /Checking the working tree/ }),
    );
    await expect(
      canvas.getAllByText('Checking the working tree', {
        exact: false,
      }),
    ).toHaveLength(1);
    await expect(canvas.getByText('Shell')).toBeVisible();
  },
};

const command = failedCommand.content.find(
  (block) => block.type === 'terminal',
)?.command;

if (!command)
  throw new Error('Recorded catalog needs the failed shell command');

const outputPreviewId = 'command-output-preview';

const shellBox = { name: 'Shell' };

export const FailedCommands: Story = {
  args: failedCommandsGroup,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    const group = canvas.getByRole('button', {
      name: 'Ran 2 commands · 1 failed',
    });

    await userEvent.click(group);

    // The failed command, once a person opens its row, says how it exited.
    const row = canvas.getByRole('button', { name: command });

    await userEvent.click(row);
    await expect(canvas.getByText(/^exit 2 ·/)).toBeVisible();
  },
};

// Nothing opens by itself: opening the group leaves each row folded, and a row opens only on its own press.
export const RowsStayFoldedUntilPressed: Story = {
  args: failedCommandsGroup,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');

    const group = canvas.getByRole('button', {
      name: 'Ran 2 commands · 1 failed',
    });

    await expect(group).toHaveAttribute(expandedAttribute, 'false');
    await userEvent.click(group);

    const row = canvas.getByRole('button', { name: command });

    await expect(row).toHaveAttribute(expandedAttribute, 'false');
    await expect(canvas.queryByRole('group', shellBox)).toBeNull();
    await userEvent.click(row);
    await expect(row).toHaveAttribute(expandedAttribute, 'true');
    await expect(canvas.getAllByRole('group', shellBox)).toHaveLength(1);
  },
};

// The only command of a group draws its box under the group's title, its output folded until a person shows it.
export const OneCommandOutputFoldedUntilPressed: Story = {
  args: oneCommandGroup,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    await userEvent.click(canvas.getByRole('button', { expanded: false }));
    await expect(canvas.getByRole('group', shellBox)).toBeVisible();
    await expect(canvas.queryByTestId(outputPreviewId)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Show output' }));
    await expect(canvas.getByTestId(outputPreviewId)).toBeVisible();
  },
};

export const AnsweredLiveHeader: Story = {
  args: allowedOnceHeaderGroup,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    await expect(canvas.getAllByText('You allowed this once')).toHaveLength(1);
    await userEvent.click(
      canvas.getByRole('button', {
        name: allowedOnceHeaderGroup.group.liveHeader.text,
      }),
    );
    await expect(canvas.getAllByText('You allowed this once')).toHaveLength(1);
  },
};
