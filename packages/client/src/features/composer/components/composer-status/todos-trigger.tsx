import {
  countPlanSteps,
  startedPlanSteps,
  type PlanEntry,
} from '@repo/contracts';
import {
  Icon,
  IconSizeContext,
  IconSlot,
} from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { Chevron } from '@repo/kit/primitives/status/chevron';
import { cn } from '@repo/kit/utils';
import type { JSX, ReactNode } from 'react';
import { Pressable, View } from 'react-native';

interface TodosTriggerProps {
  entries: PlanEntry[];
  disabled: boolean;
  expanded: boolean;
  toggle: () => void;
  // What rides the row before its chevron: a phone's Changes chip, and nothing on a wide window.
  trailing?: ReactNode;
}

function TodosIcon(): JSX.Element {
  return (
    <IconSlot>
      <Icon name="checklist" />
    </IconSlot>
  );
}

// The checklist as the tray's own row, never a pill, on every width.
export function createTodosTrigger(props: TodosTriggerProps): JSX.Element {
  return <TodosRow {...props} />;
}

const todosRowClass =
  'group w-full min-h-composer-tray-row flex-row flex-nowrap items-center gap-1.5 pl-4 pr-3 rounded-t-2xl web:hover:bg-hover';

const todosRowPress = (
  props: TodosTriggerProps,
): React.ComponentProps<typeof Pressable> => ({
  role: 'button',
  accessibilityLabel: 'Todos',
  'aria-expanded': props.expanded,
  disabled: props.disabled,
  onPress: props.toggle,
  className: cn(todosRowClass, props.disabled && 'opacity-35'),
});

function TodosRow(props: TodosTriggerProps): JSX.Element {
  return (
    <Pressable {...todosRowPress(props)}>
      <IconSizeContext value={{ size: 'sm', fixed: true }}>
        <TodosIcon />
        <TodosRowWords {...props} />
        {props.trailing}
        <Chevron direction={props.expanded ? 'down' : 'up'} />
      </IconSizeContext>
    </Pressable>
  );
}

function todosProgressLabel(entries: PlanEntry[]): string {
  return `${startedPlanSteps(countPlanSteps(entries))}/${entries.length}`;
}

/*
 * The step under way gives the row's width up to whatever rides it: with the Changes totals there, the count alone
 * says where the Plan stands, and a step cut to a letter or two says nothing.
 */
function TodosRowWords({ entries, trailing }: TodosTriggerProps): JSX.Element {
  const current = entries.find((entry) => entry.status === 'in_progress');

  return (
    <View className="min-w-0 flex-1 flex-row flex-nowrap items-center gap-1.5">
      <TodosRowProgress entries={entries} />
      {current && !trailing && <TodosRowStep content={current.content} />}
    </View>
  );
}

function TodosRowProgress({
  entries,
}: Pick<TodosTriggerProps, 'entries'>): JSX.Element {
  return (
    <View className="shrink-0 select-none web:whitespace-nowrap">
      <Text role="control" selectable={false} numberOfLines={1}>
        {todosProgressLabel(entries)}
      </Text>
    </View>
  );
}

// The step under way, cut short before it reaches the chevron at the row's end.
function TodosRowStep({ content }: { content: string }): JSX.Element {
  return (
    <View className="min-w-0 shrink">
      <Text role="control" tone="muted" numberOfLines={1} selectable={false}>
        {content}
      </Text>
    </View>
  );
}
