import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { View } from 'react-native';
import { FeedMediaContext } from '../../hooks/feed-media-context';
import { storyFeedMediaWithoutPoster } from '../feed-media/feed-media.mocks';
import { AgentMessage } from './agent-message';
import {
  answeredMessage,
  chartAnswer,
  imageAnswer,
  invalidChart,
  mediaAnswer,
  pairedCharts,
  codeAnswer,
  rolesChart,
  shellAnswer,
  shellBlockAnswer,
  streamingCommandAnswer,
  streamingChart,
  streamingMessage,
  tableAnswer,
} from './agent-message-fixtures';
import { RunCommandContext } from './run-command';

const meta = {
  title: 'Feed/AgentMessage',
  component: AgentMessage,
  // A recorded Agent message and the same row while its text streams.
  argTypes: { row: { control: false } },
  args: answeredMessage,
} satisfies Meta<typeof AgentMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

// A finished answer, as markdown on the Feed with no bubble.
export const Answered: Story = { args: answeredMessage };

// The same answer caught mid-stream, so its last block streams.
export const Streaming: Story = { args: streamingMessage };

// The videos and images an answer names draw under it as thumbnails; one that cannot load keeps its name.
export const MediaAnswer: Story = { args: mediaAnswer };

// The Server could make no poster for a recording, so its own first frame stands in.
export const MediaAnswerWithoutPoster: Story = {
  args: mediaAnswer,
  decorators: [
    (Story) => (
      <FeedMediaContext value={storyFeedMediaWithoutPoster}>
        <Story />
      </FeedMediaContext>
    ),
  ],
};

// A Session page runs what the person presses; a story stands in for it.
const runnable: NonNullable<Story['decorators']> = [
  (Story) => (
    <RunCommandContext value={() => {}}>
      <Story />
    </RunCommandContext>
  ),
];

// The Feed gives its Agent message the row's width in every rendering state.
const feedWidth: NonNullable<Story['decorators']> = [
  (Story) => (
    <View className="w-full">
      <Story />
    </View>
  ),
];

export const ImageAnswer: Story = { args: imageAnswer, decorators: feedWidth };

export const TableAnswer: Story = { args: tableAnswer, decorators: feedWidth };

export const ChartAnswer: Story = { args: chartAnswer, decorators: feedWidth };

export const StreamingChart: Story = {
  args: streamingChart,
  decorators: feedWidth,
};

export const InvalidChart: Story = {
  args: invalidChart,
  decorators: feedWidth,
};

export const RolesChart: Story = { args: rolesChart, decorators: feedWidth };

export const PairedCharts: Story = {
  args: pairedCharts,
  decorators: feedWidth,
};

// A command an Agent suggested: Play runs it, Copy copies it.
export const ShellAnswer: Story = {
  args: shellAnswer,
  decorators: [...runnable, ...feedWidth],
};

// Every line of a block runs, so the whole block shows above Play.
export const ShellBlockAnswer: Story = {
  args: shellBlockAnswer,
  decorators: [...runnable, ...feedWidth],
};

// Outside a Session nothing runs a command, so the same fence shows Copy alone.
export const ShellAnswerWithoutTerminal: Story = {
  args: shellAnswer,
  decorators: feedWidth,
};

// A fence of another language is code: no Play.
export const CodeAnswer: Story = {
  args: codeAnswer,
  decorators: [...runnable, ...feedWidth],
};

// Nothing to run until the fence closes: half a command line is not the command.
export const StreamingCommandAnswer: Story = {
  args: streamingCommandAnswer,
  decorators: [...runnable, ...feedWidth],
};
