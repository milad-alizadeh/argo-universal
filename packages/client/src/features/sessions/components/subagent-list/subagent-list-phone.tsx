import type { Subagent, Workflow } from '@repo/contracts';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { List } from '@repo/kit/primitives/lists/list';
import type { JSX } from 'react';
import {
  subagentMarkDescriptor,
  workflowMarkDescriptor,
} from '../../../../lib/product/subagents/subagent-role';
import { workListSections } from '../work-list-sections';
import { subagentSupporting } from './subagent-format';
import {
  agentEntries,
  entryIsActive,
  type AgentEntry,
  type SubagentListProps,
} from './subagent-list-types';
import { workflowIsRunning, workflowSupporting } from './workflow-format';

type PhoneProps = SubagentListProps & { now: number };

const listProps = {
  appearance: 'grouped',
  fit: false,
  accessibilityLabel: 'Agents',
} as const;

const row = (agent: Subagent, props: PhoneProps): JSX.Element => (
  <FieldGroup.Link
    key={agent.sessionId}
    title={agent.title}
    titleTone={agent.state === 'idle' ? 'muted' : 'neutral'}
    subtitle={subagentSupporting(agent, props.now)}
    roomy
    wrapSubtitle
    leadingMark={subagentMarkDescriptor(agent)}
    disabled={!props.onSelect}
    onPress={() => props.onSelect?.(agent)}
  />
);

const noAction = (): void => undefined;

// The phone list draws no tree, so a workflow is one row that names how many agents it ran.
const workflowRow = (workflow: Workflow, props: PhoneProps): JSX.Element => (
  <FieldGroup.Link
    key={`workflow:${workflow.id}`}
    title={workflow.name}
    titleTone={workflowIsRunning(workflow) ? 'neutral' : 'muted'}
    subtitle={workflowSupporting(workflow, props.now)}
    roomy
    wrapSubtitle
    leadingMark={workflowMarkDescriptor(workflowIsRunning(workflow))}
    disabled
    onPress={noAction}
  />
);

const entryRow = (entry: AgentEntry, props: PhoneProps): JSX.Element =>
  entry.kind === 'workflow'
    ? workflowRow(entry.workflow, props)
    : row(entry.subagent, props);

function rows(props: PhoneProps): JSX.Element[] {
  return workListSections(agentEntries(props), entryIsActive, (entry) =>
    entryRow(entry, props),
  );
}

export function PhoneSubagentList(props: PhoneProps): JSX.Element {
  return <List {...listProps}>{rows(props)}</List>;
}
