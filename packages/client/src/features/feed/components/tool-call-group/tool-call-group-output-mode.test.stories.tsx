import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { FeedOutputModeProvider } from '../../stores/feed-output-mode';
import { ToolCallGroup } from './tool-call-group';
import { failedCommandsGroup } from './tool-call-group-fixtures';
import { renderRecordedActivity } from './tool-call-group-preview.mocks';

const meta = {
  title: 'Tests/Feed/ToolCallGroup/OutputMode',
  component: ToolCallGroup,
  args: { ...failedCommandsGroup, renderActivity: renderRecordedActivity },
} satisfies Meta<typeof ToolCallGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

const { group } = failedCommandsGroup;

// Two groups of commands in one Feed, which shares one output mode between them.
function TwoGroups(): React.JSX.Element {
  return (
    <FeedOutputModeProvider>
      <View className="gap-2">
        <ToolCallGroup group={group} renderActivity={renderRecordedActivity} />
        <ToolCallGroup
          group={{ ...group, id: `${group.id}-again` }}
          renderActivity={renderRecordedActivity}
        />
      </View>
    </FeedOutputModeProvider>
  );
}

// Show output in one transcript opens every group of commands in the Feed; Hide output closes them again.
export const FeedWide: Story = {
  render: () => <TwoGroups />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');

    const headers = (): HTMLElement[] =>
      canvas.getAllByRole('button', { name: group.title });

    const [first] = headers();

    if (!first) throw new Error('The story needs its groups');

    await userEvent.click(first);
    await userEvent.click(canvas.getByRole('button', { name: 'Show output' }));

    await waitFor(() =>
      expect(
        headers().map((header) => header.getAttribute('aria-expanded')),
      ).toEqual(['true', 'true']),
    );
    await expect(
      canvas.getAllByTestId('command-output-preview').length,
    ).toBeGreaterThan(2);

    const [hide] = canvas.getAllByRole('button', { name: 'Hide output' });

    if (!hide) throw new Error('An open transcript offers Hide output');

    await userEvent.click(hide);
    await waitFor(() =>
      expect(
        headers().map((header) => header.getAttribute('aria-expanded')),
      ).toEqual(['false', 'false']),
    );
  },
};
