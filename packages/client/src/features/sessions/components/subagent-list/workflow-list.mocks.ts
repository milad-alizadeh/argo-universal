import type { Workflow, WorkflowAgent } from '@repo/contracts';
import { runningSubagent, subagentNow } from './subagent-list.mocks';

const sonnet = 'claude-sonnet-5-5';

const agent = (
  label: string,
  overrides: Partial<WorkflowAgent> = {},
): WorkflowAgent => ({
  label,
  phaseIndex: 1,
  model: null,
  state: 'running',
  tokens: null,
  durationMs: null,
  ...overrides,
});

const reviewPhases = [
  { index: 1, title: 'Review' },
  { index: 2, title: 'Synthesise' },
];

// A seven-reviewer council in its first phase: five reviewers running, two finished.
export const runningWorkflow: Workflow = {
  sessionId: 'parent-session',
  id: 'workflow-council',
  toolCallId: 'tool-workflow',
  name: 'council-review',
  description: 'Seven reviewers read the branch, then one synthesises',
  state: 'running',
  tokens: 212_400,
  startedAt: subagentNow - 184_000,
  endedAt: null,
  durationMs: 184_000,
  phases: reviewPhases,
  agents: [
    agent('security'),
    agent('architecture'),
    agent('performance'),
    agent('tests', {
      state: 'done',
      model: sonnet,
      durationMs: 61_000,
      tokens: 41_200,
    }),
    agent('accessibility', {
      state: 'done',
      model: sonnet,
      durationMs: 58_000,
      tokens: 38_900,
    }),
  ],
};

// The same council once it ended: Claude Code's file names each agent's model, time and tokens.
export const finishedWorkflow: Workflow = {
  ...runningWorkflow,
  state: 'completed',
  tokens: 412_300,
  endedAt: subagentNow - 20_000,
  durationMs: 296_000,
  agents: [
    ...[
      'security',
      'architecture',
      'performance',
      'tests',
      'accessibility',
    ].map((label, index) =>
      agent(label, {
        state: 'done',
        model: sonnet,
        durationMs: 58_000 + index * 4_000,
        tokens: 38_000 + index * 2_100,
      }),
    ),
    agent('synthesis', {
      phaseIndex: 2,
      state: 'done',
      model: 'claude-opus-5-5',
      durationMs: 74_000,
      tokens: 96_300,
    }),
  ],
};

export const workflowStates = {
  running: { workflows: [runningWorkflow], subagents: [runningSubagent] },
  finished: {
    workflows: [finishedWorkflow],
    subagents: [
      { ...runningSubagent, state: 'idle', durationMs: 120_000 } as const,
    ],
  },
  workflowOnly: { workflows: [runningWorkflow], subagents: [] },
};
