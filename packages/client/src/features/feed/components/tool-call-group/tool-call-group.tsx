import type { LiveHeader } from '@repo/contracts';
import { nativePhoneTouchTargetClass } from '@repo/kit/primitives/actions/pressable';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import { useSharedFeedOutputMode } from '../../stores/feed-output-mode';
import {
  isCommandCall,
  type TranscriptPart,
  transcriptParts,
} from '../../view/command-transcript';
import type { FeedActivity, FeedGroup } from '../../view/feed-view';
import { CommandTranscript } from '../command-transcript/command-transcript';
import { useLiveHeaderTitle } from '../live-header/live-header';
import { ToolCallDisclosure } from '../tool-call-disclosure';
import {
  activityKey,
  bodyLiveCall,
  liveHeaderOf,
  liveToolCall,
  showsDuration,
  headerToolCall,
  visibleActivities,
} from './group-activities';
import { GroupChild } from './group-child';
import { groupHeaderProps } from './group-header-props';
import { groupImageAside } from './group-images';
import { GroupLiveId } from './group-live-id';

const idleHeader: LiveHeader = {
  text: '',
  startedAt: null,
  source: { type: 'working' },
};

export interface ToolCallGroupProps {
  group: FeedGroup;
  renderActivity: (activity: FeedActivity) => ReactNode;
  initialOpen?: boolean;
  now?: number;
}

interface GroupActivitiesProps {
  items: FeedActivity[];
  renderActivity: ToolCallGroupProps['renderActivity'];
  now?: number;
}

function useGroupTrailing(group: FeedGroup, now?: number): string | undefined {
  const duration = useToolCallDuration(liveToolCall(group)?.toolCall, now);

  return showsDuration(group) ? duration : undefined;
}

const partKey = (part: TranscriptPart): string =>
  part.type === 'transcript' ? part.id : activityKey(part.activity);

/*
 * On a phone each row is a touch target tall, which already spaces the rows, so they take no gap of their own.
 * Consecutive commands draw as one transcript, which spaces its own lines.
 */
function GroupActivities({
  items,
  renderActivity,
  now,
}: GroupActivitiesProps): React.JSX.Element {
  const touchTarget = nativePhoneTouchTargetClass();

  return (
    <View className={cn('gap-2 wide-type:gap-1.5', touchTarget && 'gap-0')}>
      {transcriptParts(items).map((part) =>
        part.type === 'transcript' ? (
          <View key={partKey(part)} className={cn(touchTarget && 'py-1')}>
            <CommandTranscript calls={part.calls} now={now} />
          </View>
        ) : (
          <View
            key={partKey(part)}
            className={cn('justify-center', touchTarget)}
          >
            {renderActivity(part.activity)}
          </View>
        ),
      )}
    </View>
  );
}

// One component whether or not a live header titles the group, so the header coming and going keeps the open state.
function GroupBody(props: ToolCallGroupProps): React.JSX.Element {
  const live = bodyLiveCall(props.group);

  return (
    <GroupLiveId value={live?.toolCall.id}>
      <GroupChild value>
        <GroupActivities
          items={visibleActivities(props.group)}
          renderActivity={props.renderActivity}
          now={props.now}
        />
      </GroupChild>
    </GroupLiveId>
  );
}

interface GroupHeader {
  liveHeader: LiveHeader | undefined;
  title: string;
}

function useGroupHeader({ group, now }: ToolCallGroupProps): GroupHeader {
  const liveHeader = liveHeaderOf(group);

  const title = useLiveHeaderTitle(
    liveHeader ?? idleHeader,
    now,
    headerToolCall(group),
  );

  return { liveHeader, title };
}

// A group that ran commands opens with the Feed's Expanded output mode and closes with Compact; its key carries the output mode so a switch resets it.
function useOutputModeOpening(
  props: ToolCallGroupProps,
): Pick<ToolCallGroupProps, 'initialOpen'> & { entryKey: string } {
  const outputMode = useSharedFeedOutputMode();

  const follows =
    outputMode !== undefined &&
    visibleActivities(props.group).some(isCommandCall);

  if (!follows)
    return { entryKey: props.group.id, initialOpen: props.initialOpen };

  return {
    entryKey: `${props.group.id}:${outputMode}`,
    initialOpen: props.initialOpen ?? outputMode === 'expanded',
  };
}

export function ToolCallGroup(props: ToolCallGroupProps): React.JSX.Element {
  const { liveHeader, title } = useGroupHeader(props);
  const trailing = useGroupTrailing(props.group, props.now);
  const opening = useOutputModeOpening(props);

  return (
    <ToolCallDisclosure
      {...groupHeaderProps(props.group, liveHeader, title)}
      {...opening}
      disabled={visibleActivities(props.group).length === 0}
      trailing={liveHeader ? undefined : trailing}
      aside={groupImageAside(props.group)}
      flushBodyOnPhone
    >
      <GroupBody {...props} />
    </ToolCallDisclosure>
  );
}
