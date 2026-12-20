import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { ToolCallRow } from './tool-call-row';
import {
  commandWithoutOutput,
  completedToolCall,
  failedArgoOperation,
  leasedArgoOperation,
  mcpDetails,
  rawToolCall,
  readWithRawOutput,
  runningToolCall,
  toolCallWithoutOutput,
} from './tool-call-row-fixtures';

const meta = {
  title: 'Feed/ToolCallRow',
  component: ToolCallRow,
  argTypes: {
    row: { control: false },
    initialOpen: { control: 'boolean' },
    awaitingApproval: { control: 'boolean' },
  },
  args: completedToolCall,
} satisfies Meta<typeof ToolCallRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/*
 * No story for a failed or stopped read: the recordings hold neither, and the settled
 * label it would add is one line of the row's own output.
 */

// Still running: the title reads in the present and the row marks itself as working.
export const Running: Story = { args: runningToolCall };

// Running with nothing reported yet: no chevron, since there is nothing to open.
export const NothingYet: Story = { args: toolCallWithoutOutput };

// Settled: the title reads in the past and the row opens on its output.
export const Completed: Story = { args: completedToolCall };

// A command the Agent has not yet sent output for: its command line, not its raw input.
export const RunningCommand: Story = {
  args: { ...commandWithoutOutput, initialOpen: true },
};

// A Read whose file came only as raw output: the file itself, under its name.
export const RawFile: Story = { args: readWithRawOutput };

// An MCP call with no content blocks: its arguments and result as labelled fields.
export const RawInputAndOutput: Story = { args: rawToolCall };

export const McpDetails: Story = { args: mcpDetails };

// An Argo Operation the Server refused: named as Argo's own, failed in words, its error as prose.
export const FailedArgoOperation: Story = { args: failedArgoOperation };

// An Argo Operation that returned: its params, then its result, as labelled fields.
export const LeasedArgoOperation: Story = { args: leasedArgoOperation };
