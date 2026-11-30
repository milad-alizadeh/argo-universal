import type { SessionInspectorContent } from '../session-inspector-content';
import type { SectionFacts, SessionItems } from './session-section';

// The Agents this Session started, not the Installed Agents the Agents page lists.
export const agentsFacts = {
  key: 'subagents',
  title: 'Agents',
  icon: 'agent',
  offered: ({ subagents, workflows }: SessionItems): boolean =>
    Boolean(subagents?.length || workflows?.length),
  // Each Subagent, and each agent a workflow ran.
  count: ({ subagents }: SessionInspectorContent): number =>
    (subagents?.workflows ?? []).reduce(
      (count, workflow) => count + workflow.agents.length,
      subagents?.subagents.length ?? 0,
    ),
} satisfies SectionFacts;
