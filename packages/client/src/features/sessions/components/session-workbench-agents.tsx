import type { Subagent, Workflow } from '@repo/contracts';
import { Text } from '@repo/kit/primitives/content/text';
import { TintedAvatar } from '@repo/kit/tinted-avatar';
import { useClock } from '@repo/kit/use-clock';
import { useId, type ReactElement, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { StackedSummaryIcon } from '../../../lib/product/stacked-summary';
import {
  subagentRoleMark,
  workflowMark,
  workflowMarkDescriptor,
} from '../../../lib/product/subagents/subagent-role';
import { subagentSupporting } from './subagent-list/subagent-format';
import {
  agentEntries,
  entryIsActive,
  entryKey,
  type AgentEntry,
  type SubagentListProps,
} from './subagent-list/subagent-list-types';
import { SubagentMark } from './subagent-list/subagent-mark';
import { workflowSupporting } from './subagent-list/workflow-format';
import { activePreview } from './workbench-preview';
import { WorkbenchShowMore } from './workbench-show-more';

type OpenAgent = (agent: Subagent) => void;

// A Subagent row opens its Feed; a workflow row opens the Agents list, where its agents nest.
type Props = SubagentListProps & {
  onOpen: OpenAgent;
  onOpenWorkflow: () => void;
};

type RowProps = {
  title: string;
  supporting: string;
  mark: ReactNode;
  onOpen: () => void;
};

// An Agent the card draws as a row; the idle ones it counts in its footer.
export const isWorking = (agent: Subagent): boolean => agent.state !== 'idle';

export function WorkbenchAgents(props: Props): ReactElement {
  const { rows } = activePreview(agentEntries(props), entryIsActive);
  const now = useClock(rows.length > 0, props.now);

  const row = (entry: AgentEntry): ReactElement =>
    entry.kind === 'workflow' ? (
      <WorkflowCardRow
        key={entryKey(entry)}
        workflow={entry.workflow}
        now={now}
        onOpen={props.onOpenWorkflow}
      />
    ) : (
      <AgentRow
        key={entryKey(entry)}
        title={entry.subagent.title}
        supporting={subagentSupporting(entry.subagent, now)}
        mark={<SubagentMark subagent={entry.subagent} />}
        onOpen={() => props.onOpen(entry.subagent)}
      />
    );

  return <View>{rows.map(row)}</View>;
}

const settledMark = (entry: AgentEntry): StackedSummaryIcon =>
  entry.kind === 'workflow'
    ? workflowMark
    : subagentRoleMark(entry.subagent.role);

// The footer of the Agents card: the Agents and workflows it left out, absent when every one is a row.
export function WorkbenchMoreAgents({
  onOpen,
  ...list
}: Pick<SubagentListProps, 'subagents' | 'workflows'> & {
  onOpen: () => void;
}): ReactElement | null {
  const entries = agentEntries(list);
  const { more, done } = activePreview(entries, entryIsActive);

  const icons = entries
    .filter((entry) => !entryIsActive(entry))
    .map(settledMark);

  return <WorkbenchShowMore {...{ more, done, icons, onOpen }} />;
}

function WorkflowCardRow({
  workflow,
  now,
  onOpen,
}: {
  workflow: Workflow;
  now: number;
  onOpen: () => void;
}): ReactElement {
  const { label, status, ...mark } = workflowMarkDescriptor(true);

  return (
    <AgentRow
      title={workflow.name}
      supporting={workflowSupporting(workflow, now)}
      mark={
        <TintedAvatar
          {...mark}
          accessibilityLabel={label}
          status={
            status && { tone: status.tone, accessibilityLabel: status.label }
          }
        />
      }
      onOpen={onOpen}
    />
  );
}

const rowPressable = (
  { title, supporting, onOpen }: RowProps,
  descriptionId: string,
) =>
  ({
    role: 'button',
    accessibilityLabel: `Open ${title}`,
    accessibilityHint: supporting,
    'aria-describedby': descriptionId,
    onPress: onOpen,
    className:
      'flex-row items-start gap-2 rounded-control px-1 py-2 web:hover:bg-hover',
  }) as const;

function AgentRow(props: RowProps): ReactElement {
  const descriptionId = useId();

  return (
    <Pressable {...rowPressable(props, descriptionId)}>
      {props.mark}
      <AgentText
        title={props.title}
        supporting={props.supporting}
        descriptionId={descriptionId}
      />
    </Pressable>
  );
}

type AgentTextProps = {
  title: string;
  supporting: string;
  descriptionId: string;
};

function AgentText(props: AgentTextProps): ReactElement {
  return (
    <View className="min-w-0 flex-1 gap-0.5">
      <Text numberOfLines={1}>{props.title}</Text>
      <View nativeID={props.descriptionId}>
        <Text role="secondary" tone="muted">
          {props.supporting}
        </Text>
      </View>
    </View>
  );
}
