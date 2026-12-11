import type {
  AgentThought,
  ContentBlock,
  LiveHeader,
  Notice,
  Plan,
  SessionUpdate,
  SessionMessage,
  ToolCallUpdate,
  TurnEnd,
} from '@repo/contracts';

export interface FeedToolCall {
  type: 'tool_call';
  awaitingApproval?: boolean;
  row: ToolCallUpdate;
}

interface FeedThought {
  type: 'thought';
  row: AgentThought;
}

// How an Exploration draws its header; the state, never this title, tells whether it is open.
export const explorationTitle = (state: 'open' | 'settled'): string =>
  state === 'open' ? 'Exploring' : 'Explored';

export interface FeedExploration {
  type: 'exploration';
  id: string;
  // Open while any of its calls still runs.
  state: 'open' | 'settled';
  toolCalls: ToolCallUpdate[];
}

interface FeedNotice {
  type: 'row';
  row: Notice;
}

export type FeedActivity =
  | FeedToolCall
  | FeedThought
  | FeedExploration
  | FeedNotice;

export type FeedGroup = {
  type: 'group';
  id: string;
  title: string;
  items: FeedActivity[];
  // The live header drawn as this group's title, merged in while the Turn runs; the Session row shows the same line.
  liveHeader?: LiveHeader;
} & (
  | { state: 'settled' }
  | {
      state: 'open';
      live?: { toolCall: ToolCallUpdate; awaitingApproval: boolean };
    }
);

// One `subagent_update` action, drawn as a Feed row that opens the Subagent's Feed.
export interface FeedSubagent {
  type: 'subagent';
  id: string;
  subagentSessionId: string;
  kind: 'started' | 'messaged' | 'replied' | 'permission' | 'elicitation';
  // The Agent's name for the child.
  title: string;
  // Tints and names the row's avatar; Argo falls back to the General mark without one.
  role: string | null;
}

interface FeedStandaloneRow {
  type: 'row';
  // The words are still being said on a Conversation: live, not stored. The Feed draws them in place at its tail.
  partial?: boolean;
  row: Exclude<
    SessionUpdate,
    { sessionUpdate: 'tool_call_update' | 'agent_thought' | 'subagent_update' }
  >;
}

export interface FeedTurnEnd {
  type: 'turn_end';
  row: Notice;
  end: TurnEnd;
}

interface ChildReply {
  type: 'child_reply';
  row: SessionMessage;
}

export interface ParentResult {
  type: 'parent_result';
  id: string;
  position: number;
  revision: number;
  content: readonly ContentBlock[];
  // The child Feed position the result arrived at; a result stored without one draws last.
  childPosition?: number;
}

// One Session this Session's Agent started, with the finished `session.new` call that started it.
export interface StartedSession {
  sessionId: string;
  serverId?: string;
  // Drawn instead of the Session's row where the App draws no Session rows.
  row: ToolCallUpdate;
}

// Sessions this Session's Agent started one after another, drawn together as their Sessions list rows.
export interface FeedStartedSessions {
  type: 'started_sessions';
  // The first start's row id, which keys the item.
  id: string;
  sessions: StartedSession[];
}

export interface FeedDelegated {
  type: 'delegated';
  id: string;
  sourceSessionId: string;
  title: string;
  onOpen: () => void;
  kind: 'permission' | 'elicitation';
}

export type FeedViewItem =
  | ParentResult
  | ChildReply
  | FeedActivity
  | FeedGroup
  | FeedStandaloneRow
  | FeedSubagent
  | FeedStartedSessions
  | FeedDelegated
  | FeedTurnEnd;

// The active Plan sits above the Composer.
export interface FeedView {
  items: FeedViewItem[];
  plan: Plan | null;
}

// A group, an exploration and a Subagent row carry their own id; every other item is keyed by its row.
export const feedItemKey = (item: FeedViewItem): string =>
  'id' in item ? item.id : item.row.id;
