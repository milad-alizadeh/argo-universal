import type { PlanEntry } from '@repo/contracts';
import type { JSX, ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTodosReveal } from '../../hooks/use-todos-reveal';
import { TodoSteps } from './todo-steps';
import { createTodosTrigger } from './todos-trigger';

export interface ComposerTodosProps {
  entries: PlanEntry[];
  disabled: boolean;
  // What rides the row before its chevron: a phone's Changes chip.
  trailing?: ReactNode;
}

type TodosReveal = ReturnType<typeof useTodosReveal>;

interface RevealedTodosProps {
  entries: PlanEntry[];
  reveal: TodosReveal;
}

function RevealedTodos({ entries, reveal }: RevealedTodosProps): JSX.Element {
  const revealProps = todosRevealProps(reveal);

  return (
    <Animated.View testID="composer-todo-steps" {...revealProps}>
      <MeasuredTodos {...{ entries, reveal }} />
    </Animated.View>
  );
}

// The Plan's row in the Composer's tray, on a phone as on a wide window: it opens the steps under it in place.
export function StatusTodos(props: ComposerTodosProps): JSX.Element {
  const reveal = useTodosReveal();

  const trigger = createTodosTrigger({
    ...props,
    expanded: reveal.expanded,
    toggle: reveal.toggle,
  });

  return (
    <View>
      {trigger}
      <RevealedTodos entries={props.entries} reveal={reveal} />
    </View>
  );
}

type TodosVisibility = {
  'aria-hidden': boolean;
  accessibilityElementsHidden: boolean;
  className: string;
  style: TodosReveal['style'];
};

function todosRevealProps(reveal: TodosReveal): TodosVisibility {
  return {
    'aria-hidden': !reveal.expanded,
    accessibilityElementsHidden: !reveal.expanded,
    className: reveal.expanded
      ? 'overflow-hidden pointer-events-auto'
      : 'overflow-hidden pointer-events-none',
    style: reveal.style,
  };
}

function MeasuredTodos({ entries, reveal }: RevealedTodosProps): JSX.Element {
  return (
    <View className="absolute top-0 left-0 right-0" onLayout={reveal.onLayout}>
      <TodoSteps entries={entries} />
    </View>
  );
}
