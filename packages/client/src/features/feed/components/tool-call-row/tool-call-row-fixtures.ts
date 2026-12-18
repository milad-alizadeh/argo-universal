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

const argoServer = 'argo-e998a34297004e808319cc59295d24a0';

// An Agent's call of an Argo Operation that the Server refused, as Claude reports it.
export const failedArgoOperation = {
  row: {
    ...recordedToolCall('mcp-raw'),
    name: `mcp__${argoServer}__operation_run`,
    title: `${argoServer}: operation_run`,
    status: 'failed',
    state: 'settled',
    rawInput: {
      id: 'simulator.lease',
      params: { sessionId: 'e998a342-9700-4e80-8319-cc59295d24a0' },
    },
    rawOutput: {
      error:
        'This Mac has 3 Simulators in use, booted or leased, and allows 3; none ended in time. Try again once a Session archives or its app Run stops, or ask the person to shut down a Simulator booted outside Argo.',
    },
  },
  initialOpen: true,
} satisfies ToolCallRowProps;
