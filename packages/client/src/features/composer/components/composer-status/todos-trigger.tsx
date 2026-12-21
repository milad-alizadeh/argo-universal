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

/*
 * The row itself is no button: what rides it, such as the Changes entry, is a button of its own, and the web draws
 * `role="button"` as a `<button>`, which may hold no button inside it. So the row is a plain frame with its press
 * regions beside each other: the checklist and its words, then whatever rides the row, then the chevron.
 */
function TodosRow(props: TodosTriggerProps): JSX.Element {
  return (
    <View
      testID="composer-todos-row"
      className={cn(todosRowClass, props.disabled && 'opacity-35')}
    >
      <IconSizeContext value={{ size: 'sm', fixed: true }}>
        <Pressable {...todosPress(props)}>
          <TodosIcon />
          <TodosRowWords {...props} />
        </Pressable>
        {props.trailing}
        <TodosDisclosure {...props} />
      </IconSizeContext>
    </View>
  );
}

const todosPress = (
  props: TodosTriggerProps,
): React.ComponentProps<typeof Pressable> => ({
  role: 'button',
  accessibilityLabel: 'Todos',
  'aria-expanded': props.expanded,
  disabled: props.disabled,
  onPress: props.toggle,
  className: 'min-w-0 flex-1 flex-row flex-nowrap items-center gap-1.5',
});

/*
 * The chevron opens the steps as the row's words do. It is the Todos button's second hand rather than a control of
 * its own: no role, hidden from assistive tech and no keyboard stop, so the screen reader hears one Todos button and
 * Tab goes from it to whatever rides the row.
 */
function TodosDisclosure(props: TodosTriggerProps): JSX.Element {
  return (
    <Pressable
      testID="composer-todos-chevron"
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      focusable={false}
      tabIndex={-1}
      hitSlop={6}
      disabled={props.disabled}
      onPress={props.toggle}
      className="shrink-0"
    >
      <Chevron direction={props.expanded ? 'down' : 'up'} />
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
    <>
      <TodosRowProgress entries={entries} />
      {current && !trailing && <TodosRowStep content={current.content} />}
    </>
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
