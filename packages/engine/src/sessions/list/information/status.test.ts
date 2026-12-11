import { expect, it } from 'vitest';
import { deriveSessionStatus, type SessionStatusInput } from './status';

const idle: SessionStatusInput = {
  needsInput: false,
  running: false,
  failure: null,
  latestTurnFailed: false,
  latestTurnInterrupted: false,
  hasUnreadAgentMessage: false,
};

it.each([
  [
    'needs_input',
    {
      needsInput: true,
      running: true,
      failure: 'failed',
      hasUnreadAgentMessage: true,
    },
  ],
  [
    'running',
    { running: true, failure: 'failed', hasUnreadAgentMessage: true },
  ],
  ['failed', { failure: 'failed', hasUnreadAgentMessage: true }],
  ['failed', { latestTurnFailed: true, hasUnreadAgentMessage: true }],
  [
    'unread',
    {
      latestTurnFailed: true,
      latestTurnInterrupted: true,
      hasUnreadAgentMessage: true,
    },
  ],
  ['unread', { hasUnreadAgentMessage: true }],
  ['idle', {}],
  ['idle', { latestTurnFailed: true, latestTurnInterrupted: true }],
] as const)('derives %s with %j', (expected, input): void => {
  expect(deriveSessionStatus({ ...idle, ...input })).toBe(expected);
});
