import { describe, expect, it } from 'vitest';
import {
  endedState,
  endedWorkflow,
  spawnedWorkflow,
  withProgress,
} from './progress';

const spawned = spawnedWorkflow(
  'session-1',
  {
    sessionUpdate: 'async_task_spawned',
    asyncTaskId: 'task-1',
    name: 'council-review',
    taskType: 'workflow',
    description: 'Seven reviewers',
    toolCallId: 'tool-1',
  },
  1000,
);

const step = (description: string, lastToolName: string, totalTokens = 0) =>
  ({
    sessionUpdate: 'async_task_progress',
    asyncTaskId: 'task-1',
    description,
    lastToolName,
    usage: { totalTokens },
  }) as const;

describe('a workflow as its Agent reports it', () => {
  it('starts running with no phases or agents', () => {
    expect(spawned).toMatchObject({
      id: 'task-1',
      toolCallId: 'tool-1',
      name: 'council-review',
      state: 'running',
      startedAt: 1000,
      endedAt: null,
      progress: { phases: [], agents: [] },
    });
  });

  it('learns phases and agents in the order its steps name them', () => {
    const reviewed = [
      step('Review: security', 'security'),
      step('Review: tests', 'tests', 500),
      step('Review: security', 'security', 900),
      step('Summarise: summary', 'summary', 1200),
    ].reduce(withProgress, spawned);

    expect(reviewed.tokens).toBe(1200);
    expect(reviewed.progress.phases).toEqual([
      { index: 1, title: 'Review' },
      { index: 2, title: 'Summarise' },
    ]);
    expect(
      reviewed.progress.agents.map(({ label, phaseIndex, state }) => ({
        label,
        phaseIndex,
        state,
      })),
    ).toEqual([
      { label: 'security', phaseIndex: 1, state: 'running' },
      { label: 'tests', phaseIndex: 1, state: 'running' },
      { label: 'summary', phaseIndex: 2, state: 'running' },
    ]);
  });

  it('keeps its progress when a step names no phase', () => {
    expect(withProgress(spawned, step('Starting', 'x')).progress).toEqual(
      spawned.progress,
    );
  });

  it.each([
    { state: 'completed', ended: 'completed', agent: 'done' },
    { state: 'failed', ended: 'failed', agent: 'failed' },
    { state: 'cancelled', ended: 'stopped', agent: 'stopped' },
  ] as const)(
    'ends $state with its running agents',
    ({ state, ended, agent }) => {
      const running = withProgress(spawned, step('Review: tests', 'tests'));
      const workflowState = endedState(state);

      expect(workflowState).toBe(ended);
      const result = endedWorkflow(running, ended, 4000);

      expect(result).toMatchObject({ state: ended, endedAt: 4000 });
      expect(result.progress.agents[0]?.state).toBe(agent);
    },
  );

  it('keeps the first end time when the Agent reports the end again', () => {
    const once = endedWorkflow(spawned, 'completed', 4000);

    expect(endedWorkflow(once, 'completed', 5000).endedAt).toBe(4000);
  });

  it('does not end on a state that is not an ending', () => {
    expect(endedState('running')).toBeUndefined();
  });
});
