import type { Workflow, WorkflowAgent } from '@repo/contracts';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { TintedAvatar } from '@repo/kit/tinted-avatar';
import type { JSX } from 'react';
import { workflowMarkDescriptor } from '../../../../lib/product/subagents/subagent-role';
import {
  workflowAgentSupporting,
  workflowIsRunning,
  workflowProgress,
  workflowSupporting,
} from './workflow-format';

function WorkflowMark({ running }: { running: boolean }): JSX.Element {
  const { label, status, ...mark } = workflowMarkDescriptor(running);

  return (
    <TintedAvatar
      {...mark}
      accessibilityLabel={label}
      status={status && { tone: status.tone, accessibilityLabel: status.label }}
    />
  );
}

const agentRow = (agent: WorkflowAgent): JSX.Element => (
  <ListItem
    key={agent.label}
    title={agent.label}
    tone={agent.state === 'running' ? undefined : 'muted'}
    subtitle={workflowAgentSupporting(agent) || undefined}
    leading={<WorkflowMark running={agent.state === 'running'} />}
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
      key={workflow.id}
      title={workflow.name}
      tone={running ? undefined : 'muted'}
      subtitle={workflowSupporting(workflow, now)}
      leading={<WorkflowMark running={running} />}
      progress={workflowProgress(workflow)}
    >
      {workflow.agents.map(agentRow)}
    </ListItem>
  );
}
