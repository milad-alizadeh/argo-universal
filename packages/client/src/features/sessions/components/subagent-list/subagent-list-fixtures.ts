import type { SubagentListProps } from './subagent-list';
import { subagentNow, subagentStates } from './subagent-list.mocks';
import { workflowStates } from './workflow-list.mocks';

// A story supplies onSelect; a fixture is the Session's Subagents and the clock they read against.
type SubagentListFixture = Omit<SubagentListProps, 'onSelect'>;

// One Subagent per state the rows draw: running, needs input, finished and cancelled.
export const severalMixedSubagents = {
  subagents: subagentStates.severalMixed,
  now: subagentNow,
} satisfies SubagentListFixture;

export const oneRunningSubagent = {
  subagents: subagentStates.oneRunning,
  now: subagentNow,
} satisfies SubagentListFixture;

export const allFinishedSubagents = {
  subagents: subagentStates.allFinished,
  now: subagentNow,
} satisfies SubagentListFixture;

// One running Agent per Agent role: every role mark, side by side.
export const everyRoleSubagents = {
  subagents: subagentStates.everyRole,
  now: subagentNow,
} satisfies SubagentListFixture;

export const noSubagents = {
  subagents: subagentStates.none,
  now: subagentNow,
} satisfies SubagentListFixture;

// A running workflow beside a running Subagent: the workflow is a parent row whose agents nest under it.
export const runningWorkflowAgents = {
  ...workflowStates.running,
  now: subagentNow,
} satisfies SubagentListFixture;

export const finishedWorkflowAgents = {
  ...workflowStates.finished,
  now: subagentNow,
} satisfies SubagentListFixture;

export const workflowOnlyAgents = {
  ...workflowStates.workflowOnly,
  now: subagentNow,
} satisfies SubagentListFixture;
