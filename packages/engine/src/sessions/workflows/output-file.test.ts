import { describe, expect, it } from 'vitest';
import { readWorkflowOutput } from './output-file';

// Trimmed from the file Claude Code wrote for a real two-agent workflow.
const file = JSON.stringify({
  summary: 'Two tiny haiku agents reply alpha and beta in parallel',
  agentCount: 2,
  logs: [],
  workflowProgress: [
    { type: 'workflow_phase', index: 1, title: 'Reply' },
    {
      type: 'workflow_agent',
      index: 1,
      label: 'alpha',
      phaseIndex: 1,
      model: 'claude-haiku-5-5',
      state: 'done',
      tokens: 38_447,
      durationMs: 602,
      resultPreview: 'alpha',
    },
    {
      type: 'workflow_agent',
      index: 2,
      label: 'beta',
      phaseIndex: 1,
      state: 'cancelled',
    },
    { type: 'workflow_log', text: 'skipped' },
  ],
  totalTokens: 76_893,
});

describe('readWorkflowOutput', () => {
  it('reads the phases, agents and tokens of a finished workflow', () => {
    expect(readWorkflowOutput(file)).toEqual({
      tokens: 76_893,
      progress: {
        phases: [{ index: 1, title: 'Reply' }],
        agents: [
          {
            label: 'alpha',
            phaseIndex: 1,
            model: 'claude-haiku-5-5',
            state: 'done',
            tokens: 38_447,
            durationMs: 602,
          },
          {
            label: 'beta',
            phaseIndex: 1,
            model: null,
            state: 'stopped',
            tokens: null,
            durationMs: null,
          },
        ],
      },
    });
  });

  it('refuses a file that is not a workflow', () => {
    expect(() => readWorkflowOutput('{"result":1}')).toThrow(
      'workflowProgress',
    );
  });
});
