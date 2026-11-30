import {
  agentEntries,
  entryIsActive,
  type SubagentListProps,
} from './subagent-list-types';
import { workflowAgentCount } from './workflow-format';

// The Session's Agents: its Subagents and every agent its workflows ran.
export const sessionAgentCount = ({
  subagents,
  workflows = [],
}: Pick<SubagentListProps, 'subagents' | 'workflows'>): number =>
  subagents.length + workflowAgentCount(workflows);

export const sessionAgentsRunning = (
  props: Pick<SubagentListProps, 'subagents' | 'workflows'>,
): boolean => agentEntries(props).some(entryIsActive);
