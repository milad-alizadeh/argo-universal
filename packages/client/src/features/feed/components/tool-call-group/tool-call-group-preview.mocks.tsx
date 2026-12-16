import type * as React from 'react';
import { View } from 'react-native';
import type { FeedActivity } from '../../view/feed-view';
import { CommandTranscript } from '../command-transcript/command-transcript';
import { startedAt } from '../recorded-tool-calls.mocks';
import { ToolCallRow } from '../tool-call-row/tool-call-row';

type Exploration = Extract<FeedActivity, { type: 'exploration' }>;

type ToolCallActivity = Extract<FeedActivity, { type: 'tool_call' }>;

function RecordedExploration({
  activity,
}: {
  activity: Exploration;
}): React.JSX.Element {
  return (
    <View className="gap-2 wide-type:gap-1.5">
      {activity.toolCalls.map((row) => (
        <ToolCallRow key={row.id} row={row} />
      ))}
    </View>
  );
}

function RecordedCommand({
  activity,
}: {
  activity: ToolCallActivity;
}): React.JSX.Element {
  return (
    <CommandTranscript
      calls={[activity]}
      now={startedAt(activity.row) + 23000}
    />
  );
}

export function renderRecordedActivity(
  activity: FeedActivity,
): React.JSX.Element {
  if (activity.type === 'exploration')
    return <RecordedExploration activity={activity} />;

  if (activity.type === 'tool_call')
    return <RecordedCommand activity={activity} />;
  throw new Error('This recording needs only commands and exploration');
}

export function renderOperationActivity(
  activity: FeedActivity,
): React.JSX.Element {
  if (activity.type !== 'tool_call')
    throw new Error('The Operation preview needs a Tool call');

  return <ToolCallRow row={activity.row} />;
}
