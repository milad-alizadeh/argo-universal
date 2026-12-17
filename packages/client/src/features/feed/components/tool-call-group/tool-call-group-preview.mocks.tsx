import type * as React from 'react';
import { View } from 'react-native';
import { drawsCommandTranscript } from '../../view/command-transcript';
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

// The group draws its own commands; any other call reaching here is a plain Tool call row, as in the Feed.
function RecordedCommand({
  activity,
}: {
  activity: ToolCallActivity;
}): React.JSX.Element {
  if (!drawsCommandTranscript(activity.row))
    return <ToolCallRow row={activity.row} />;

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
