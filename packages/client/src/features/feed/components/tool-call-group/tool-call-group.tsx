import type { LiveHeader } from '@repo/contracts';
import { nativePhoneTouchTargetClass } from '@repo/kit/primitives/actions/pressable';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import { isCommandCall } from '../../view/command-transcript';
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

function GroupActivities({
  items,
  renderActivity,
  now,
}: GroupActivitiesProps): React.JSX.Element {
  const touchTarget = nativePhoneTouchTargetClass();

  return (
    <View className={cn('gap-2 wide-type:gap-1.5', touchTarget && 'gap-0')}>
      {items.map((activity) =>
        isCommandCall(activity) ? (
          <View
            key={activityKey(activity)}
            className={cn(touchTarget && 'py-1')}
          >
            <CommandTranscript calls={[activity]} now={now} />
          </View>
        ) : (
          <View
            key={activityKey(activity)}
            className={cn('justify-center', touchTarget)}
          >
            {renderActivity(activity)}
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

// Reads and searches can arrive as execute calls inside an Exploration.
function shellActivities(activity: FeedActivity): FeedActivity[] {
  if (activity.type === 'thought') return [];

  if (activity.type !== 'exploration') return [activity];

  return activity.toolCalls.map((row) => ({ type: 'tool_call', row }));
}

export function ToolCallGroup(props: ToolCallGroupProps): React.JSX.Element {
  const { liveHeader, title } = useGroupHeader(props);
  const trailing = useGroupTrailing(props.group, props.now);

  const activities = props.group.items.flatMap(shellActivities);

  // A thought or request still owns its live heading. Shell calls supply their own headings.
  const shellHeading = !liveHeader || liveHeader.source.type === 'tool_call';

  if (shellHeading && activities.length && activities.every(isCommandCall))
    return (
      <GroupChild value={activities.length > 1 || props.group.state === 'open'}>
        <CommandTranscript calls={activities} now={props.now} />
      </GroupChild>
    );

  return (
    <ToolCallDisclosure
      {...groupHeaderProps(props.group, liveHeader, title)}
      entryKey={props.group.id}
      initialOpen={props.initialOpen}
      disabled={visibleActivities(props.group).length === 0}
      trailing={liveHeader ? undefined : trailing}
      aside={groupImageAside(props.group)}
      flushBodyOnPhone
    >
      <GroupBody {...props} />
    </ToolCallDisclosure>
  );
}
