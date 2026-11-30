import type { Workflow, WorkflowAgent } from '@repo/contracts';
import { formatElapsed } from '@repo/kit/format-elapsed';
import type { ProgressBarProps } from '@repo/kit/primitives/status/progress-bar';
import { joined, tokensLabel } from './subagent-format';

const workflowStateLabels: Record<Workflow['state'], string> = {
  running: 'Running',
  completed: 'Finished',
  failed: 'Failed',
  stopped: 'Cancelled',
  lost: 'Interrupted',
};

const agentStateLabels: Record<WorkflowAgent['state'], string> = {
  queued: 'Queued',
  running: 'Running',
  done: 'Finished',
  failed: 'Failed',
  stopped: 'Cancelled',
};

export const workflowIsRunning = (workflow: Workflow): boolean =>
  workflow.state === 'running';

const agentsLabel = (count: number): string =>
  `${count} ${count === 1 ? 'agent' : 'agents'}`;

// A running workflow's time counts on with the clock; a finished one keeps what it took.
const elapsed = (workflow: Workflow, now: number): number =>
  workflowIsRunning(workflow)
    ? Math.max(0, now - workflow.startedAt)
    : workflow.durationMs;

export function workflowSupporting(workflow: Workflow, now: number): string {
  return joined([
    agentsLabel(workflow.agents.length),
    workflowIsRunning(workflow) ? null : workflowStateLabels[workflow.state],
    formatElapsed(elapsed(workflow, now)),
    workflow.tokens > 0 ? tokensLabel(workflow.tokens) : null,
  ]);
}

// Claude Code names a model by its id, such as `claude-sonnet-5-5`; the row says `Sonnet 5.5`.
const claudeModel = /^claude-([a-z]+)-(\d+(?:-\d+)*)$/;

export function workflowModelName(model: string | null): string | null {
  if (!model) return null;
  const [, family, version] = claudeModel.exec(model) ?? [];

  const name =
    family && version ? `${family} ${version.replaceAll('-', '.')}` : model;

  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function workflowAgentSupporting(agent: WorkflowAgent): string {
  return joined([
    workflowModelName(agent.model),
    agent.state === 'running' ? null : agentStateLabels[agent.state],
    agent.durationMs === null ? null : formatElapsed(agent.durationMs),
    tokensLabel(agent.tokens),
  ]);
}

// The phase the workflow's latest agent belongs to: the phases before it are done.
const currentPhase = (workflow: Workflow): number =>
  Math.max(0, ...workflow.agents.map((agent) => agent.phaseIndex));

// A running workflow's phases, as the step bar a Session row draws for its todos.
export function workflowProgress(
  workflow: Workflow,
): ProgressBarProps | undefined {
  const total = workflow.phases.length;

  if (!workflowIsRunning(workflow) || total === 0) return undefined;
  const done = Math.min(total, Math.max(0, currentPhase(workflow) - 1));

  return {
    value: done / total,
    steps: { done, started: done < total ? 1 : 0, total },
    tone: 'success',
    active: true,
    accessibilityLabel: `Phases: ${done} of ${total} complete`,
  };
}

// Every agent a workflow ran counts as one of the Session's Agents.
export const workflowAgentCount = (workflows: readonly Workflow[]): number =>
  workflows.reduce((count, workflow) => count + workflow.agents.length, 0);
