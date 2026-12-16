import type * as React from 'react';
import { memo, Fragment } from 'react';
import { View } from 'react-native';
import type { ImageUrl } from '../hooks/use-blob-uri';
import { toolCallFacts } from '../view/feed-row-facts';
import {
  explorationTitle,
  type FeedActivity,
  type FeedGroup,
  type FeedViewItem,
} from '../view/feed-view';
import { ChildReply, ParentResult } from './child-reply';
import { CommandTranscript } from './command-transcript/command-transcript';
import { DelegatedFeedRow } from './delegated-feed-row';
import { EditRow } from './edit-row/edit-row';
import { FeedImageUrlContext } from './feed-image';
import { renderRow } from './feed-message-row';
import { FeedNotice } from './feed-notice/feed-notice';
import { isLivePartial } from './feed/feed-entry';
import { renderToolCallSlot } from './replaceable-feed-item';
import { StartedSessionRows } from './started-sessions/started-session-rows';
import { SubagentRow } from './subagent-row/subagent-row';
import { ToolCallGroup } from './tool-call-group/tool-call-group';
import { ToolCallRow } from './tool-call-row/tool-call-row';
import { TurnEndRow } from './turn-end/turn-end';

export interface FeedItemProps {
  item: FeedViewItem;
  imageUrl: ImageUrl;
  // Opens a Subagent row's Feed, where the Session offers one.
  onOpenSubagent?: (subagentSessionId: string) => void;
  // Fixes the clock a merged live header counts from, for stories and tests.
  now?: number;
  // The Agent is writing into this item now, so an Agent message draws the caret.
  streaming?: boolean;
}

type ToolCallActivity = Extract<
  FeedActivity,
  { type: 'tool_call' | 'thought' }
>;

type ToolCall = Extract<FeedActivity, { type: 'tool_call' }>['row'];

const hasContent = (row: ToolCall, type: string): boolean =>
  row.content.some((block) => block.type === type);

const isEdit = (row: ToolCall): boolean =>
  toolCallFacts(row).isEdit && hasContent(row, 'diff');

function coreToolCallRow(row: ToolCall): React.JSX.Element {
  return isEdit(row) ? <EditRow row={row} /> : <ToolCallRow row={row} />;
}

const toolCallRow = (row: ToolCall): React.JSX.Element =>
  renderToolCallSlot(row, coreToolCallRow);

const explorationRow = (row: ToolCall): React.JSX.Element => (
  <ToolCallRow row={row} />
);

// Thoughts draw nothing in the Feed; a command alone is a transcript of one, whose lines are Replaceable Slots.
function toolCallActivityRow(
  activity: ToolCallActivity,
): React.JSX.Element | null {
  if (activity.type !== 'tool_call') return null;

  return toolCallFacts(activity.row).isCommand ? (
    <CommandTranscript calls={[activity]} />
  ) : (
    toolCallRow(activity.row)
  );
}

const FeedActivityRow = memo(function FeedActivityRow({
  activity,
}: {
  activity: FeedActivity;
}) {
  if (activity.type === 'exploration')
    return explorationRows(activity.toolCalls);

  return activity.type === 'row' ? (
    <FeedNotice row={activity.row} />
  ) : (
    toolCallActivityRow(activity)
  );
});

const renderActivity = (activity: FeedActivity): React.JSX.Element => (
  <FeedActivityRow activity={activity} />
);

// One item of the Feed view, drawn by the row component for its kind.
export const FeedItem = memo(function FeedItem({
  item,
  ...drawing
}: FeedItemProps) {
  return (
    <FeedImageUrlContext.Provider value={drawing.imageUrl}>
      {item.type === 'turn_end' ? (
        <TurnEndRow end={item.end} />
      ) : (
        renderFeedItem(item, drawing)
      )}
    </FeedImageUrlContext.Provider>
  );
});

type GroupLike = Extract<FeedViewItem, { type: 'group' | 'exploration' }>;

type Drawing = Omit<FeedItemProps, 'item'>;

const isGroupLike = (item: FeedViewItem): item is GroupLike =>
  item.type === 'group' || item.type === 'exploration';

// An exploration draws as a group of its own.
const groupOf = (item: GroupLike): FeedGroup =>
  item.type === 'group'
    ? item
    : {
        type: 'group',
        id: item.id,
        title: explorationTitle(item.state),
        state: item.state,
        items: [item],
      };

function renderFeedItem(
  item: Exclude<FeedViewItem, { type: 'turn_end' }>,
  drawing: Drawing,
): React.JSX.Element | null {
  if (item.type === 'delegated') return <DelegatedFeedRow item={item} />;

  if (item.type === 'row')
    return renderRow(item.row, drawing, isLivePartial(item));

  return renderNonRow(item, drawing);
}

function renderNonRow(
  item: Exclude<FeedViewItem, { type: 'turn_end' | 'row' | 'delegated' }>,
  drawing: Drawing,
): React.JSX.Element | null {
  if (item.type === 'child_reply') return <ChildReply row={item.row} />;

  if (item.type === 'parent_result')
    return <ParentResult id={item.id} content={item.content} />;

  return renderRemaining(item, drawing);
}

function renderRemaining(
  item: Exclude<
    FeedViewItem,
    { type: 'turn_end' | 'row' | 'child_reply' | 'parent_result' | 'delegated' }
  >,
  drawing: Drawing,
): React.JSX.Element | null {
  if (item.type === 'subagent')
    return <SubagentRow item={item} onOpen={drawing.onOpenSubagent} />;

  if (item.type === 'started_sessions')
    return <StartedSessionRows item={item} />;

  return renderActivityItem(item, drawing.now);
}

function explorationRows(rows: ToolCall[]): React.JSX.Element {
  return (
    <View className="gap-2 wide-type:gap-1.5">
      {rows.map((row) => (
        <Fragment key={row.id}>
          {renderToolCallSlot(row, explorationRow)}
        </Fragment>
      ))}
    </View>
  );
}

function renderActivityItem(
  item: Exclude<
    FeedViewItem,
    {
      type:
        | 'turn_end'
        | 'row'
        | 'subagent'
        | 'started_sessions'
        | 'child_reply'
        | 'parent_result'
        | 'delegated';
    }
  >,
  now: number | undefined,
): React.JSX.Element {
  if (!isGroupLike(item)) return <FeedActivityRow activity={item} />;

  const group = groupOf(item);

  return (
    <ToolCallGroup group={group} renderActivity={renderActivity} now={now} />
  );
}
