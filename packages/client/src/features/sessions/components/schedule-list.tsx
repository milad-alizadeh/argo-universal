import {
  IconButton,
  type IconButtonProps,
} from '@repo/kit/primitives/actions/icon-button';
import { Text } from '@repo/kit/primitives/content/text';
import { List, ListSection } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { Dialog } from '@repo/kit/primitives/overlays/dialog';
import { Tooltip } from '@repo/kit/primitives/overlays/tooltip';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import type { ScheduleControls } from '../hooks/use-schedules';
import { ScheduleDeleteView } from './schedule-delete-view';
import { EditSchedule, FollowUpEditor } from './schedule-form';

type Schedules = ScheduleControls;

type Schedule = Schedules['items'][number];

export const scheduleTitle = (schedule: Schedule): string =>
  schedule.prompt.find((block) => block.type === 'text')?.text ??
  'Scheduled Prompt';

const minute = 60;

function scheduleInterval(seconds: number | null): string {
  if (seconds === null) return 'Once';

  return seconds % minute === 0
    ? `Every ${seconds / minute} min`
    : `Every ${seconds} s`;
}

// The Workbench card previews this many Schedules; the rest wait in the full list.
export const schedulePreviewLimit = 2;

// A previewed Schedule's line under its prompt: its cadence while active, else where it stands.
export const schedulePreviewValue = (item: Schedule): string =>
  item.state === 'active'
    ? scheduleInterval(item.intervalSeconds)
    : timing(item);

function previewRow(item: Schedule): React.JSX.Element {
  const label = schedulePreviewValue(item);

  return (
    <View key={item.id} className="flex-row items-center gap-2 px-1 py-2">
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1}>{scheduleTitle(item)}</Text>
        <Text role="secondary" tone="muted" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
}

export function SchedulePreview({
  schedules,
}: {
  schedules?: Schedules;
}): React.JSX.Element {
  return (
    <View>
      {schedules?.items.slice(0, schedulePreviewLimit).map(previewRow)}
    </View>
  );
}

const time = (stamp: number): string =>
  new Date(stamp).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

type RowProps = { item: Schedule; controls: Schedules };

function timing(item: Schedule): string {
  switch (item.state) {
    case 'completed':
      return 'Completed';
    case 'expired':
      return 'Expired';
    case 'paused':
      return 'Paused';
    case 'active':
      return item.endsAt !== null && item.nextAt >= item.endsAt
        ? 'No remaining occurrence'
        : 'Next ' + time(item.nextAt);
  }
}

const last = (item: Schedule): string =>
  item.lastQueuedAt === null
    ? 'Never queued'
    : 'Last queued at ' + time(item.lastQueuedAt);

const shortTitleLength = 80;

// A Prompt can run to pages; the delete question names it by its start.
function shortTitle(item: Schedule): string {
  const title = scheduleTitle(item).trim();

  return title.length > shortTitleLength
    ? `${title.slice(0, shortTitleLength).trimEnd()}…`
    : title;
}

// A native ghost button is only as large as its glyph, so a phone draws the circle a finger needs.
const iconLook = Platform.select<Pick<IconButtonProps, 'size' | 'variant'>>({
  web: { size: 'sm', variant: 'ghost' },
  default: { size: 'md', variant: 'secondary' },
});

type OpenDialog = 'edit' | 'delete' | undefined;

function ScheduleIcon({
  label,
  ...props
}: Pick<IconButtonProps, 'icon' | 'disabled' | 'onPress'> & {
  label: string;
}): React.JSX.Element {
  return (
    <Tooltip label={label}>
      <IconButton
        {...props}
        accessibilityLabel={`${label} Schedule`}
        {...iconLook}
        muted
      />
    </Tooltip>
  );
}

function PauseControl({ item, controls }: RowProps): React.JSX.Element | null {
  if (item.state !== 'active' && item.state !== 'paused') return null;

  return (
    <ScheduleIcon
      label={item.paused ? 'Resume' : 'Pause'}
      icon={item.paused ? 'play' : 'pause'}
      disabled={controls.disabled}
      onPress={() => controls.manage(item.id, item.paused ? 'resume' : 'pause')}
    />
  );
}

// A task Schedule that repeats on the calendar has nothing to edit here: Scheduled edits it, and it has no end time.
const editable = (item: Schedule): boolean =>
  !item.listed || item.intervalSeconds !== null;

function ScheduleActions({ item, controls }: RowProps): React.JSX.Element {
  const [dialog, setDialog] = useState<OpenDialog>();
  const close = (): void => setDialog(undefined);

  const remove = (): void => {
    controls.manage(item.id, 'delete');
    close();
  };

  return (
    <View className="flex-row items-center justify-end gap-1 native:gap-2">
      {editable(item) ? (
        <ScheduleIcon
          label="Edit"
          icon="edit"
          disabled={controls.disabled}
          onPress={() => setDialog('edit')}
        />
      ) : null}
      <PauseControl item={item} controls={controls} />
      <ScheduleIcon
        label="Delete"
        icon="delete"
        disabled={controls.disabled}
        onPress={() => setDialog('delete')}
      />
      <Dialog open={dialog !== undefined} onOpenChange={close}>
        {dialog === 'edit' ? (
          <EditSchedule item={item} controls={controls} close={close} />
        ) : null}
        {dialog === 'delete' ? (
          <ScheduleDeleteView
            name={shortTitle(item)}
            saving={controls.disabled}
            onDelete={remove}
          />
        ) : null}
      </Dialog>
    </View>
  );
}

function description(item: Schedule): string {
  const cadence = scheduleInterval(item.intervalSeconds) + ' · ' + timing(item);
  const end = item.endsAt === null ? last(item) : 'Ends ' + time(item.endsAt);

  return cadence + '\n' + end;
}

function ScheduleEntry(props: RowProps): React.JSX.Element {
  const { item } = props;

  return (
    <ListItem
      title={scheduleTitle(item)}
      subtitle={description(item)}
      subtitleLines={2}
      multiline
      control={<ScheduleActions {...props} />}
    />
  );
}

export function ScheduleList({
  schedules,
}: {
  schedules?: Schedules;
}): React.JSX.Element {
  return (
    <List>
      <ListSection>
        {schedules?.canCreate ? <FollowUpEditor controls={schedules} /> : null}
        {schedules?.items.map((item) => (
          <ScheduleEntry key={item.id} item={item} controls={schedules} />
        ))}
      </ListSection>
    </List>
  );
}
