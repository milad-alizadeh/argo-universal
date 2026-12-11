import type { Subagent, Workflow } from '@repo/contracts';
import { workflowIsRunning } from './workflow-format';

export interface SubagentListProps {
  subagents: Subagent[];
  // Background workflows: each is a group of agents that are not Sessions of their own.
  workflows?: Workflow[];
  onSelect?: (subagent: Subagent) => void;
  now?: number;
}

// One row of the Agents list: a Subagent, or a workflow with its agents under it.
export type AgentEntry =
  | { kind: 'subagent'; subagent: Subagent }
  | { kind: 'workflow'; workflow: Workflow };

export const agentEntries = ({
  subagents,
  workflows = [],
}: SubagentListProps): AgentEntry[] => [
  ...workflows.map((workflow) => ({ kind: 'workflow', workflow }) as const),
  ...subagents.map((subagent) => ({ kind: 'subagent', subagent }) as const),
];

export const entryIsActive = (entry: AgentEntry): boolean =>
  entry.kind === 'workflow'
    ? workflowIsRunning(entry.workflow)
    : entry.subagent.state !== 'idle';

export const entryKey = (entry: AgentEntry): string =>
  entry.kind === 'workflow'
    ? `workflow:${entry.workflow.id}`
    : entry.subagent.sessionId;
