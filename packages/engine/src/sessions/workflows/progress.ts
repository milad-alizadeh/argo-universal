import type {
  WorkflowAgent,
  WorkflowAgentState,
  WorkflowPhase,
  WorkflowProgress,
  WorkflowRecord,
  WorkflowState,
} from '@repo/contracts';
import type { AsyncTaskUpdate } from '../../agents';

type Spawn = Extract<AsyncTaskUpdate, { sessionUpdate: 'async_task_spawned' }>;

type Progress = Extract<
  AsyncTaskUpdate,
  { sessionUpdate: 'async_task_progress' }
>;

export const noProgress: WorkflowProgress = { phases: [], agents: [] };

export const spawnedWorkflow = (
  sessionId: string,
  spawn: Spawn,
  now: number,
): WorkflowRecord => ({
  sessionId,
  id: spawn.asyncTaskId,
  toolCallId: spawn.toolCallId ?? null,
  name: spawn.name,
  description: spawn.description ?? null,
  state: 'running',
  tokens: 0,
  startedAt: now,
  endedAt: null,
  progress: noProgress,
});

// Claude Code describes a workflow's latest step as `<phase>: <agent>`, and names the agent again as the last tool.
const step = (
  progress: Progress,
): { phase: string; label: string } | undefined => {
  const description = progress.description ?? '';
  const colon = description.indexOf(': ');

  if (colon <= 0) return undefined;

  return {
    phase: description.slice(0, colon),
    label: progress.lastToolName ?? description.slice(colon + 2),
  };
};

const phaseIndex = (phases: readonly WorkflowPhase[], title: string): number =>
  phases.find((phase) => phase.title === title)?.index ?? phases.length + 1;

const runningAgent = (label: string, index: number): WorkflowAgent => ({
  label,
  phaseIndex: index,
  model: null,
  state: 'running',
  tokens: null,
  durationMs: null,
});

const withStep = (
  progress: WorkflowProgress,
  { phase, label }: { phase: string; label: string },
): WorkflowProgress => {
  const index = phaseIndex(progress.phases, phase);

  const phases = progress.phases.some((known) => known.index === index)
    ? progress.phases
    : [...progress.phases, { index, title: phase }];

  const known = progress.agents.some((agent) => agent.label === label);

  const agents = known
    ? progress.agents
    : [...progress.agents, runningAgent(label, index)];

  return { phases, agents };
};

export const withProgress = (
  record: WorkflowRecord,
  progress: Progress,
): WorkflowRecord => {
  const latest = step(progress);

  return {
    ...record,
    tokens: progress.usage?.totalTokens ?? record.tokens,
    progress: latest ? withStep(record.progress, latest) : record.progress,
  };
};

const endedStates = {
  completed: 'completed',
  failed: 'failed',
  cancelled: 'stopped',
  stopped: 'stopped',
  killed: 'stopped',
} as const satisfies Record<string, WorkflowState>;

// The Agent's word for how a task ended; a state that is no ending gives none.
export const endedState = (state: string): WorkflowState | undefined =>
  Object.entries(endedStates).find(([key]) => key === state)?.[1];

const agentEnding: Record<WorkflowState, WorkflowAgentState> = {
  running: 'running',
  completed: 'done',
  failed: 'failed',
  stopped: 'stopped',
  lost: 'stopped',
};

// An agent still shown running when its workflow ends ends with it.
export const endedWorkflow = (
  record: WorkflowRecord,
  state: WorkflowState,
  now: number,
): WorkflowRecord => ({
  ...record,
  state,
  endedAt: record.endedAt ?? now,
  progress: {
    ...record.progress,
    agents: record.progress.agents.map((agent) =>
      agent.state === 'running' || agent.state === 'queued'
        ? { ...agent, state: agentEnding[state] }
        : agent,
    ),
  },
});
