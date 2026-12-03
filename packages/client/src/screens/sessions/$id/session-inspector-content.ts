import type { ChangesViewProps } from '#features/changes';
import type {
  SessionHeaderProps,
  ShellPanelProps,
  SubagentListProps,
} from '#features/sessions';
import type { ScheduleControls } from '#features/sessions';
import type { SessionRuns, SessionSimulator } from '#features/sessions';
import type { SessionPluginCard } from './sections/plugin-card-section';
import type { AgentFeedSlot } from './session-agents-tab';
import type { CreatePullRequestAction } from './use-create-pull-request';

// The Subagent whose Feed the Session has open, and the way back to its list.
export interface OpenSubagentFeed {
  sessionId: string;
  onBack: () => void;
}

// What a Session gives its Sections to draw from.
export interface SessionInspectorContent {
  schedules?: ScheduleControls;
  header?: SessionHeaderProps;
  renderSubagentFeed?: AgentFeedSlot;
  subagents?: SubagentListProps;
  // Set while a Subagent's Feed is open over the Agents list.
  openSubagentFeed?: OpenSubagentFeed;
  shells?: ShellPanelProps;
  runs?: SessionRuns;
  // The Checkout's Simulator, absent while no app in it can open in one.
  simulator?: SessionSimulator;
  // The Session's changed files; absent until the page loads them.
  changes?: ChangesViewProps;
  createPullRequest?: CreatePullRequestAction;
  // The Plugin cards the Session has open, which the Workbench stacks after Argo's own (ADR-0035).
  pluginCards?: readonly SessionPluginCard[];
}
