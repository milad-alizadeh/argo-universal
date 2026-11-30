import type { Workflow } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  workflowAgentCount,
  workflowModelName,
  workflowProgress,
  workflowSupporting,
} from './workflow-format';
import { finishedWorkflow, runningWorkflow } from './workflow-list.mocks';

const now = runningWorkflow.startedAt + 184_000;

describe('workflowModelName', () => {
  it.each([
    ['claude-sonnet-5-5', 'Sonnet 5.5'],
    ['claude-haiku-5', 'Haiku 5'],
    ['gpt-6.2', 'Gpt-6.2'],
    [null, null],
  ])('names %s as %s', (model, name) => {
    expect(workflowModelName(model)).toBe(name);
  });
});

describe('workflowProgress', () => {
  it('fills the phases before the latest agent’s and starts its own', () => {
    expect(workflowProgress(runningWorkflow)?.steps).toEqual({
      done: 0,
      started: 1,
      total: 2,
    });
  });

  it('draws no bar once the workflow ends', () => {
    expect(workflowProgress(finishedWorkflow)).toBeUndefined();
  });

  it('draws no bar before any phase is known', () => {
    const fresh: Workflow = { ...runningWorkflow, phases: [], agents: [] };

    expect(workflowProgress(fresh)).toBeUndefined();
  });
});

describe('workflowSupporting', () => {
  it('counts a running workflow’s agents, its time so far and its tokens', () => {
    expect(workflowSupporting(runningWorkflow, now)).toBe(
      '5 agents · 3m 04s · 212.4k tokens',
    );
  });

  it('names how a finished workflow ended and what it took', () => {
    expect(workflowSupporting(finishedWorkflow, now)).toBe(
      '6 agents · Finished · 4m 56s · 412.3k tokens',
    );
  });
});

it('counts every agent of every workflow', () => {
  expect(workflowAgentCount([runningWorkflow, finishedWorkflow])).toBe(11);
});
