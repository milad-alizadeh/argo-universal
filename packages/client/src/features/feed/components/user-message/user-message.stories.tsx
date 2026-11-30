import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { recordedImageUrl } from '../../../../lib/product/feed-message.mocks';
import { UserMessage } from './user-message';
import {
  clampedPrompt,
  delegatedPrompt,
  file,
  imagePrompt,
  markdownPrompt,
  spokenPrompt,
} from './user-message-fixtures';

const meta = {
  title: 'Feed/UserMessage',
  component: UserMessage,
  argTypes: { row: { control: false }, imageUrl: { control: false } },
  args: { ...markdownPrompt, imageUrl: recordedImageUrl },
} satisfies Meta<typeof UserMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

// A prompt as the person sent it: a right-aligned bubble of markdown.
export const Markdown: Story = { args: markdownPrompt };

// An attached image sits above the bubble.
export const Images: Story = { args: imagePrompt };

export const File: Story = { args: file };

// Longer than four lines: the bubble clamps behind Show more.
export const Clamped: Story = { args: clampedPrompt };

// What the person said on a Conversation shows whole, however long, with no Show more.
export const Spoken: Story = { args: spokenPrompt };

// A Session-sent Prompt keeps its sender visible above the existing message body.
export const Delegated: Story = { args: delegatedPrompt };
