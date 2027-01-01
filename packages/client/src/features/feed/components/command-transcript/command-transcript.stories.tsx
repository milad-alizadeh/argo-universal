import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { CommandTranscript } from './command-transcript';
import {
  awaitingApprovalCommand,
  commandBurst,
  failedTestRun,
  expandedCommands,
  longCommand,
  longOutput,
  passedTypecheck,
  personRunCommand,
  personRunCommandRunning,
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

// A failed run: only each command's name is coloured; its status sits on the mark, the meta and the rule.
export const FailedTestRun: Story = { args: failedTestRun };

export const PassedTypecheck: Story = { args: passedTypecheck };

export const LongOutput: Story = { args: longOutput };

export const Burst: Story = { args: commandBurst };

// A command the person pressed Play on in an Agent's message; the card says who ran it.
export const PersonRun: Story = { args: personRunCommand };

// The same command between the press and its first output.
export const PersonRunRunning: Story = { args: personRunCommandRunning };
