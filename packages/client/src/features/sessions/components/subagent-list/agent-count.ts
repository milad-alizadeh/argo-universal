import {
  agentEntries,
  entryIsActive,
  type SubagentListProps,
} from './subagent-list-types';

export const sessionAgentsRunning = (
  props: Pick<SubagentListProps, 'subagents' | 'workflows'>,
): boolean => agentEntries(props).some(entryIsActive);
