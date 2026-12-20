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

// A command whose output came only as raw output, with no content blocks.
export const commandWithRawOutput = {
  row: {
    ...recordedToolCall('execute-pending'),
    status: 'completed',
    state: 'settled',
    rawOutput: 'Already up to date.',
  },
  initialOpen: true,
} satisfies ToolCallRowProps;

// A Read whose file came only as raw output, as Codex reports it, with no content blocks.
export const readWithRawOutput = {
  row: {
    ...completedRead,
    content: [],
    rawOutput: { content: 'hello world\nsecond line\n' },
  },
  initialOpen: true,
} satisfies ToolCallRowProps;

// A Read that failed after it drew content: its body is the content, not the details.
export const failedRead = {
  row: { ...completedRead, status: 'failed' },
  initialOpen: true,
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

// When the lease began; only the run's length shows.
const leaseStart = Date.UTC(2026, 11, 18, 9);

// An Agent's call of an Argo Operation that the Server refused, as Claude reports it.
export const failedArgoOperation = {
  row: {
    ...recordedToolCall('mcp-raw'),
    name: `mcp__${argoServer}__operation_run`,
    title: `${argoServer}: operation_run`,
    status: 'failed',
    state: 'settled',
    _meta: { argo: { startedAt: leaseStart, endedAt: leaseStart + 2100 } },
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

// The same Operation once a Simulator was free: its result as fields.
export const leasedArgoOperation = {
  row: {
    ...failedArgoOperation.row,
    status: 'completed',
    _meta: { argo: { startedAt: leaseStart, endedAt: leaseStart + 1400 } },
    rawOutput: {
      device: 'iPhone 17 Pro',
      udid: '8F2C4A1E-5B7D-4C3A-9E21-6D0F7B8A9C12',
    },
  },
  initialOpen: true,
} satisfies ToolCallRowProps;
