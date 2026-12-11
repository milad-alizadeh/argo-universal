import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { recordedImageUrl } from '../../../../lib/product/feed-message.mocks';
import { UserMessage } from './user-message';
import { file } from './user-message-fixtures';

const meta = {
  title: 'Tests/Feed/UserMessage/Media',
  globals: { mode: 'light' },
  component: UserMessage,
  decorators: [
    (Story): React.JSX.Element => (
      <View className="w-full">
        <Story />
      </View>
    ),
  ],
  args: { ...file, imageUrl: recordedImageUrl },
} satisfies Meta<typeof UserMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

type PlayContext = Parameters<NonNullable<Story['play']>>[0];

const fileBlock = file.row.content.find(
  (block) => block.type === 'resource_link',
);

if (
  fileBlock?.type !== 'resource_link' ||
  !fileBlock.blob?.mime.startsWith('video/')
)
  throw new Error(
    'Recorded catalog needs an attached video in the video prompt',
  );

const { name } = fileBlock;

// An attached video draws as its poster, not as a file chip, and its name is said once.
export const AttachedVideo: Story = {
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    await expect(
      canvas.getByRole('button', { name: new RegExp(`^Play video, ${name}`) }),
    ).toBeVisible();
    await waitFor(() => expect(canvas.queryByText(name)).toBeNull());
    await expect(
      canvasElement.ownerDocument.querySelectorAll('video'),
    ).toHaveLength(0);
  },
};
