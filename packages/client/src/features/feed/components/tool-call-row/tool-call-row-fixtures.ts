import {
  completedRead,
  recordedToolCall,
  runningRead,
} from '../tool-call.mocks';
import type { ToolCallRowProps } from './tool-call-row';

export const runningToolCall = {
  row: runningRead,
} satisfies ToolCallRowProps;

const { rawInput: _input, rawOutput: _output, ...bareRead } = runningRead;

// A running call that has reported nothing yet: no content, input or output.
export const toolCallWithoutOutput = {
  row: { ...bareRead, content: [] },
} satisfies ToolCallRowProps;

export const completedToolCall = {
  row: completedRead,
} satisfies ToolCallRowProps;

export const commandWithoutOutput = {
  row: recordedToolCall('execute-pending'),
} satisfies ToolCallRowProps;

export const rawToolCall = {
  row: recordedToolCall('mcp-raw'),
  initialOpen: true,
} satisfies ToolCallRowProps;

export const mcpDetails = {
  row: {
    ...recordedToolCall('mcp-raw'),
    name: 'get_screenshot',
    title: 'figma-688241988e5d4453b682b7a37ad4ac62: get_screenshot',
    status: 'completed',
    state: 'settled',
    rawInput: { nodeId: '1:12' },
    rawOutput: undefined,
  },
  initialOpen: true,
} satisfies ToolCallRowProps;
