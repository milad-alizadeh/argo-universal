import type { Workflow, WorkflowAgent } from '@repo/contracts';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { TintedAvatar } from '@repo/kit/tinted-avatar';
import type { JSX } from 'react';
import {
  workflowAgentMarkDescriptor,
  workflowMarkDescriptor,
} from '../../../../lib/product/subagents/subagent-role';
import {
  workflowAgentSupporting,
  workflowIsRunning,
  workflowProgress,
  workflowSupporting,
} from './workflow-format';

type MarkDescriptor = ReturnType<typeof workflowMarkDescriptor>;

export function WorkflowMark({
  mark: descriptor,
}: {
  mark: MarkDescriptor;
}): JSX.Element {
  const { label, status, ...mark } = descriptor;

  return (
    <TintedAvatar
      {...mark}
      accessibilityLabel={label}
      status={status && { tone: status.tone, accessibilityLabel: status.label }}
    />
  );
}

// Agents may share a label, so a row is keyed by its place in the workflow.
const agentRow = (agent: WorkflowAgent, index: number): JSX.Element => (
  <ListItem
    key={`${index}:${agent.label}`}
    title={agent.label}
    tone={agent.state === 'running' ? undefined : 'muted'}
    subtitle={workflowAgentSupporting(agent) || undefined}
    leading={
      <WorkflowMark
        mark={workflowAgentMarkDescriptor(agent.state === 'running')}
      />
    }
  />
);

// A workflow is a parent row in the Agents list: its phases draw the step bar, and its agents nest under it.
export function WorkflowRow({
  workflow,
  now,
}: {
  workflow: Workflow;
  now: number;
}): JSX.Element {
  const running = workflowIsRunning(workflow);

  return (
    <ListItem
      title={workflow.name}
      tone={running ? undefined : 'muted'}
      subtitle={workflowSupporting(workflow, now)}
      leading={<WorkflowMark mark={workflowMarkDescriptor(running)} />}
      progress={workflowProgress(workflow)}
    >
      {workflow.agents.map(agentRow)}
    </ListItem>
  );
}
