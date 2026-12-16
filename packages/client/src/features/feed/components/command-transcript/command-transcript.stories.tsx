import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { CommandTranscript } from './command-transcript';
import {
  awaitingApprovalCommand,
  commandBurst,
  embeddedPrograms,
  expandedCommands,
  longCommand,
  longOutput,
  runningCommandTranscript,
  settledCommands,
  stoppedCommandTranscript,
  waitingCommand,
} from './command-transcript-fixtures';

const meta = {
  title: 'Feed/CommandTranscript',
  component: CommandTranscript,
  argTypes: {
    calls: { control: false },
    now: { control: 'number' },
    initialOutputMode: {
      control: 'inline-radio',
      options: ['compact', 'expanded'],
    },
  },
  args: settledCommands,
} satisfies Meta<typeof CommandTranscript>;

export default meta;

type Story = StoryObj<typeof meta>;

// Compact: each command on its own line, its status beside it.
export const Compact: Story = {};

// Expanded: what each command printed sits under it.
export const Expanded: Story = { args: expandedCommands };

// Output arriving while the command runs.
export const Running: Story = { args: runningCommandTranscript };

// Running with nothing printed yet.
export const Waiting: Story = { args: waitingCommand };

export const AwaitingApproval: Story = { args: awaitingApprovalCommand };

export const Stopped: Story = { args: stoppedCommandTranscript };

export const LongCommand: Story = { args: longCommand };

export const EmbeddedPrograms: Story = { args: embeddedPrograms };

export const LongOutput: Story = { args: longOutput };

export const Burst: Story = { args: commandBurst };
