import { describe, expect, it } from 'vitest';
import { sessionAgentCount, sessionAgentsRunning } from './agent-count';
import { runningSubagent } from './subagent-list.mocks';
import { finishedWorkflow, runningWorkflow } from './workflow-list.mocks';

const finishedSubagent = { ...runningSubagent, state: 'idle' } as const;

describe('a Session’s Agents', () => {
  it('count each workflow agent beside each Subagent', () => {
    expect(
      sessionAgentCount({
        subagents: [runningSubagent],
        workflows: [runningWorkflow],
      }),
    ).toBe(1 + runningWorkflow.agents.length);
  });

  it('are running while a workflow runs, though every Subagent finished', () => {
    expect(
      sessionAgentsRunning({
        subagents: [finishedSubagent],
        workflows: [runningWorkflow],
      }),
    ).toBe(true);
  });

  it('are not running once the workflow and Subagents end', () => {
    expect(
      sessionAgentsRunning({
        subagents: [finishedSubagent],
        workflows: [finishedWorkflow],
      }),
    ).toBe(false);
  });
});
