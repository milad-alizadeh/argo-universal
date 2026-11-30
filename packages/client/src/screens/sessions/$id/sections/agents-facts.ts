import { sessionAgentCount } from '#features/sessions';
import type { SessionInspectorContent } from '../session-inspector-content';
import type { SectionFacts, SessionItems } from './session-section';

// The Agents this Session started, not the Installed Agents the Agents page lists.
export const agentsFacts = {
  key: 'subagents',
  title: 'Agents',
  icon: 'agent',
  offered: ({ subagents, workflows }: SessionItems): boolean =>
    Boolean(subagents?.length || workflows?.length),
  count: ({ subagents }: SessionInspectorContent): number =>
    subagents ? sessionAgentCount(subagents) : 0,
} satisfies SectionFacts;
