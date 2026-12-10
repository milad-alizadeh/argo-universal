import type { ReactNode } from 'react';
import { WorkbenchAgents, WorkbenchMoreAgents } from '#features/sessions';
import {
  sessionAgentsRunning,
  type SubagentListProps,
} from '#features/sessions';
import { SessionAgentsTab } from '../session-agents-tab';
import type { SessionInspectorContent } from '../session-inspector-content';
import { agentsFacts } from './agents-facts';
import type { SectionTabHandle, SessionSection } from './session-section';

const noAgents: SubagentListProps = { subagents: [] };

// A Subagent row opens its Feed in the tab; a workflow row opens the list, where its agents nest.
const agentsSummary = (
  { subagents = noAgents, openSubagentFeed }: SessionInspectorContent,
  tab: SectionTabHandle,
): ReactNode => (
  <WorkbenchAgents
    {...subagents}
    onOpen={(agent) => {
      subagents.onSelect?.(agent);
      tab.open();
    }}
    onOpenWorkflow={() => {
      openSubagentFeed?.onBack();
      tab.open();
    }}
  />
);

// The footer opens the list, so it first closes any open Feed.
const agentsFooter = (
  { subagents = noAgents, openSubagentFeed }: SessionInspectorContent,
  tab: SectionTabHandle,
): ReactNode => (
  <WorkbenchMoreAgents
    subagents={subagents.subagents}
    workflows={subagents.workflows}
    onOpen={() => {
      openSubagentFeed?.onBack();
      tab.open();
    }}
  />
);

export const agentsSection: SessionSection = {
  ...agentsFacts,
  card: (content, tab) => ({
    summary: agentsSummary(content, tab),
    footer: agentsFooter(content, tab),
  }),
  tab: ({ subagents = noAgents, renderSubagentFeed, openSubagentFeed }) => ({
    count: agentsFacts.count({ subagents }),
    countTone: sessionAgentsRunning(subagents) ? 'success' : 'muted',
    body: (
      <SessionAgentsTab
        {...subagents}
        renderFeed={renderSubagentFeed}
        open={openSubagentFeed}
      />
    ),
  }),
};
