import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect } from 'storybook/test';
import { ToolCallRow } from '../tool-call-row/tool-call-row';
import { ToolCallGroup } from './tool-call-group';
import {
  genericGroup,
  genericHeaderGroup,
} from './tool-call-group-generic.mocks';

const pendingCall = 'execute-pending';

const priorCall = 'mcp-content';

const meta = {
  title: 'Tests/Feed/ToolCallGroup/Generic',
  component: ToolCallGroup,
  args: {
    group: genericGroup(priorCall),
    renderActivity: (activity): React.JSX.Element | null =>
      activity.type === 'tool_call' ? <ToolCallRow row={activity.row} /> : null,
  },
} satisfies Meta<typeof ToolCallGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LiveContent: Story = {
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: /^Read the issue/ }),
    );
    await expect(canvas.getByText('Issue details from MCP')).toBeVisible();
    await expect(canvas.getAllByText('Read the issue')).toHaveLength(1);
  },
};

export const LiveRawDetails: Story = {
  args: { group: genericGroup('mcp-raw') },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: /^Look up the issue/ }),
    );
    await expect(canvas.getByText(/1918/)).toBeVisible();
    await expect(canvas.getByText(/Live detail/)).toBeVisible();
    await expect(canvas.getAllByText('Look up the issue')).toHaveLength(1);
  },
};

// Execute calls without terminal blocks still expose their content while running.
export const LiveExecuteText: Story = {
  args: { group: genericGroup('execute-text') },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: /^Inspect the build/ }),
    );
    await expect(canvas.getByText('Build output in progress')).toBeVisible();
    await expect(canvas.getAllByText('Inspect the build')).toHaveLength(1);
  },
};

// Edit calls without diff blocks still expose raw input and output while running.
export const LiveEditRaw: Story = {
  args: { group: genericGroup('edit-raw') },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: /^Update configuration/ }),
    );
    await expect(canvas.getByText(/config.json/)).toBeVisible();
    await expect(canvas.getByText(/Changes pending/)).toBeVisible();
    await expect(canvas.getAllByText('Update configuration')).toHaveLength(1);
  },
};

export const LiveDeleteRaw: Story = {
  args: { group: genericGroup('delete-raw') },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: /^Remove cache/ }),
    );
    await expect(canvas.getByText(/Removal pending/)).toBeVisible();
    await expect(canvas.getAllByText('Remove cache')).toHaveLength(1);
  },
};

export const LiveMoveRaw: Story = {
  args: { group: genericGroup('move-raw') },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.click(
      canvas.getByRole('button', { name: /^Move archive/ }),
    );
    await expect(canvas.getByText(/Move pending/)).toBeVisible();
    await expect(canvas.getAllByText('Move archive')).toHaveLength(1);
  },
};

const previewId = 'command-output-preview';

const verifyTitle = /^Verify the build/;

// A group's child is titled with its command line; the group's own title keeps the Agent's description.
const verifyCommand = /^pnpm verify/;

// With other calls before it, the live call still titles the group, and keeps its own row: its detail stays closed under its own header.
type PlayContext = Parameters<NonNullable<Story['play']>>[0];

async function expectOwnRow({
  canvas,
  userEvent,
}: Pick<PlayContext, 'canvas' | 'userEvent'>): Promise<void> {
  const command = canvas.getByRole('button', { name: verifyCommand });

  await expect(command).toBeVisible();
  await expect(command).toHaveTextContent('pnpm verify');
  await expect(canvas.queryByTestId(previewId)).not.toBeInTheDocument();
  await userEvent.click(command);
  await expect(await canvas.findByTestId(previewId)).toBeVisible();
}

export const LiveCallAfterOthers: Story = {
  args: { group: genericGroup(pendingCall, priorCall) },
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await expect(
      canvas.queryByText('Ran 1 command, Called 1 tool'),
    ).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: verifyTitle }));
    await expect(
      canvas.getByRole('button', { name: /^Read the issue/ }),
    ).toBeVisible();
    await expectOwnRow({ canvas, userEvent });
  },
};

// The group's title names the live call wherever it sits; only a leading call's detail opens with the group, untitled.
function headerOwnership(width: number, followsOthers: boolean): Story {
  return {
    args: {
      group: followsOthers
        ? genericHeaderGroup(pendingCall, priorCall)
        : genericHeaderGroup(pendingCall),
    },
    play: async ({ canvas, userEvent }) => {
      await settleLayout(width);

      if (followsOthers) {
        await userEvent.click(
          canvas.getByRole('button', { name: verifyTitle }),
        );
        await expect(
          canvas.getAllByRole('button', { name: verifyTitle }),
        ).toHaveLength(1);
        await expectOwnRow({ canvas, userEvent });

        return;
      }

      await expect(
        canvas.queryByRole('button', { name: verifyTitle }),
      ).toBeNull();
      await userEvent.click(
        canvas.getByRole('button', { name: verifyCommand }),
      );
      await expect(canvas.getByTestId(previewId)).toBeVisible();
      await expect(canvas.getByTestId('command-text')).toHaveTextContent(
        'pnpm verify',
      );
    },
  };
}

export const LiveHeaderOwnsLeadingCallPhone = headerOwnership(
  layoutWidths.phone,
  false,
);

export const LiveHeaderOwnsLeadingCallWide = headerOwnership(
  layoutWidths.wide,
  false,
);

export const LiveHeaderAfterOthersPhone = headerOwnership(
  layoutWidths.phone,
  true,
);

export const LiveHeaderAfterOthersWide = headerOwnership(
  layoutWidths.wide,
  true,
);
